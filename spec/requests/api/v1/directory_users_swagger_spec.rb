require "swagger_helper"

RSpec.describe "Directory API", type: :request do
  let(:organization) { create(:organization) }
  let(:agent) { create(:user, :agent, organization: organization) }

  before { sign_in_as(viewer) }

  path "/api/v1/directory/users" do
    get "List users for pickers and @mentions" do
      tags "Directory"
      description "Staff only, within their organization, ordered by name. Agents receive id, name, email, " \
                  "role, avatar_color, active and handle; leads and admins also title and invitation_pending. Paginated."
      produces "application/json"
      parameter name: :q, in: :query, required: false, schema: { type: :string, maxLength: 200 },
                description: "Case-insensitive match on name or email; only the first 200 characters are used"
      parameter name: :role, in: :query, required: false,
                schema: { type: :string, enum: User::ROLES + %w[staff] },
                description: '"staff" means agent, lead and admin'
      parameter name: :active, in: :query, required: false, schema: { type: :boolean, default: true },
                description: "false lists deactivated users instead"
      parameter name: :page, in: :query, required: false, schema: { type: :integer, default: 1 }
      parameter name: :per_page, in: :query, required: false, schema: { type: :integer, default: 25, maximum: 100 }

      response "200", "users" do
        let(:viewer) { agent }
        let(:role) { "staff" }

        schema type: :object,
               properties: {
                 users: { type: :array, items: {
                   type: :object,
                   properties: {
                     id: { type: :integer }, name: { type: :string }, email: { type: :string },
                     role: { type: :string, enum: User::ROLES }, avatar_color: { type: :string, nullable: true },
                     active: { type: :boolean }, handle: { type: :string },
                     title: { type: :string, nullable: true, description: "Leads and admins only" },
                     invitation_pending: { type: :boolean, description: "Leads and admins only" }
                   },
                   required: %w[id name email role avatar_color active handle]
                 } },
                 meta: { type: :object, properties: { page: { type: :integer }, pages: { type: :integer },
                                                      count: { type: :integer } },
                         required: %w[page pages count] }
               },
               required: %w[users meta]

        run_test! do
          expect(json["users"].pluck("id")).to eq([ agent.id ])
        end
      end

      response "403", "customers may not list users" do
        let(:viewer) { create(:user, organization: organization) }

        schema "$ref" => "#/components/schemas/error"
        run_test!
      end
    end
  end
end
