require "swagger_helper"

RSpec.describe "Tickets API", type: :request do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }
  let(:customer) { create(:user, organization: organization) }
  let!(:ticket) { create(:ticket, :open, organization: organization, requester: customer, subject: "Printer jam") }

  before { sign_in_as(agent) }

  path "/api/v1/tickets" do
    get "List tickets" do
      tags "Tickets"
      description "Staff see the organization's tickets; customers only their own. Paginated."
      produces "application/json"
      parameter name: "status[]", in: :query, required: false, style: :form, explode: true,
                schema: { type: :array, items: { type: :string, enum: Ticket::STATUSES } }
      parameter name: "priority[]", in: :query, required: false, style: :form, explode: true,
                schema: { type: :array, items: { type: :string, enum: Ticket::PRIORITIES } }
      parameter name: :assignee_id, in: :query, required: false, schema: { type: :string },
                description: 'A user id, "me" or "none"'
      parameter name: :team_id, in: :query, required: false, schema: { type: :string }
      parameter name: :category_id, in: :query, required: false, schema: { type: :string }
      parameter name: :requester_id, in: :query, required: false, schema: { type: :integer }
      parameter name: :tag, in: :query, required: false, schema: { type: :string }
      parameter name: :q, in: :query, required: false, schema: { type: :string },
                description: "Full-text search over subject, description, messages and requester"
      parameter name: :sla, in: :query, required: false, schema: { type: :string, enum: %w[breached due_soon ok] }
      parameter name: :created_from, in: :query, required: false, schema: { type: :string, format: :date }
      parameter name: :created_to, in: :query, required: false, schema: { type: :string, format: :date }
      parameter name: :sort, in: :query, required: false,
                schema: { type: :string, enum: TicketFilter::SORTS.keys, default: TicketFilter::DEFAULT_SORT }
      parameter name: :page, in: :query, required: false, schema: { type: :integer, default: 1 }
      parameter name: :per_page, in: :query, required: false, schema: { type: :integer, default: 25, maximum: 100 }

      response "200", "tickets" do
        let(:q) { "printer" }

        schema type: :object,
               properties: {
                 tickets: { type: :array, items: { "$ref" => "#/components/schemas/ticket" } },
                 meta: { type: :object, properties: { page: { type: :integer }, pages: { type: :integer },
                                                      count: { type: :integer } },
                         required: %w[page pages count] }
               },
               required: %w[tickets meta]

        run_test! do
          expect(json["tickets"].pluck("number")).to eq([ ticket.number ])
        end
      end
    end

    post "Create a ticket" do
      tags "Tickets"
      description "Customers open tickets for themselves (priority low/normal/high). Staff must give requester_id."
      consumes "application/json"
      produces "application/json"
      parameter name: :body, in: :body, schema: {
        type: :object,
        properties: {
          subject: { type: :string }, description: { type: :string },
          priority: { type: :string, enum: Ticket::PRIORITIES }, category_id: { type: :integer },
          requester_id: { type: :integer, description: "Staff only" },
          channel: { type: :string, enum: Ticket::CHANNELS, description: "Staff only" },
          status: { type: :string, enum: Ticket::STATUSES, description: "Staff only" },
          assignee_id: { type: :integer, description: "Staff only" },
          team_id: { type: :integer, description: "Staff only" },
          tags: { type: :array, items: { type: :string }, description: "Staff only" }
        },
        required: %w[subject description]
      }

      response "201", "created" do
        let(:body) { { subject: "VPN down", description: "No route", requester_id: customer.id, priority: "high" } }

        schema type: :object, properties: { ticket: { "$ref" => "#/components/schemas/ticket_detail" } }
        run_test!
      end

      response "422", "invalid" do
        let(:body) { { subject: "", description: "Details", requester_id: customer.id } }

        schema "$ref" => "#/components/schemas/errors"
        run_test!
      end
    end
  end

  path "/api/v1/tickets/{number}" do
    parameter name: :number, in: :path, schema: { type: :integer }

    get "Show a ticket" do
      tags "Tickets"
      produces "application/json"

      response "200", "ticket" do
        let(:number) { ticket.number }

        schema type: :object, properties: { ticket: { "$ref" => "#/components/schemas/ticket_detail" } }
        run_test!
      end

      response "404", "not in your organization (or not yours, for customers)" do
        let(:number) { create(:ticket, number: 9999).number }

        schema "$ref" => "#/components/schemas/error"
        run_test!
      end
    end

    patch "Update a ticket" do
      tags "Tickets"
      description "Staff only. Agents may change tickets that are theirs or unassigned, and assign only to " \
                  "themselves; leads and admins anything. Every changed field writes a ticket event."
      consumes "application/json"
      produces "application/json"
      parameter name: :body, in: :body, schema: {
        type: :object,
        properties: {
          subject: { type: :string }, status: { type: :string, enum: Ticket::STATUSES },
          priority: { type: :string, enum: Ticket::PRIORITIES }, assignee_id: { type: :integer, nullable: true },
          team_id: { type: :integer, nullable: true }, category_id: { type: :integer, nullable: true },
          add_tags: { type: :array, items: { type: :string } }, remove_tags: { type: :array, items: { type: :string } }
        }
      }

      response "200", "updated" do
        let(:number) { ticket.number }
        let(:body) { { status: "solved", add_tags: [ "hardware" ] } }

        schema type: :object, properties: { ticket: { "$ref" => "#/components/schemas/ticket_detail" } }
        run_test! do
          expect(json.dig("ticket", "status")).to eq("solved")
        end
      end

      response "403", "not allowed to change this ticket" do
        let(:number) { create(:ticket, organization: organization, requester: customer, assignee: create(:user, :agent, organization: organization)).number }
        let(:body) { { status: "solved" } }

        schema "$ref" => "#/components/schemas/error"
        run_test!
      end
    end
  end
end
