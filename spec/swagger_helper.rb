require "rails_helper"

RSpec.configure do |config|
  # `rake rswag:specs:swaggerize` writes here; rswag-api serves it at /api-docs/v1/swagger.yaml.
  config.openapi_root = Rails.root.join("swagger").to_s

  person = {
    type: :object,
    properties: { id: { type: :integer }, name: { type: :string }, email: { type: :string },
                  avatar_color: { type: :string, nullable: true } },
    required: %w[id name avatar_color]
  }

  config.openapi_specs = {
    "v1/swagger.yaml" => {
      openapi: "3.0.1",
      info: {
        title: "Help desk API",
        version: "v1",
        description: "Cookie-session JSON API. Sign in with POST /api/v1/session; send the CSRF-TOKEN " \
                     "cookie back in the X-CSRF-Token header on writes."
      },
      servers: [ { url: "/" } ],
      components: {
        securitySchemes: {
          session_cookie: { type: :apiKey, in: :cookie, name: "session_id" }
        },
        schemas: {
          error: { type: :object, properties: { error: { type: :string } }, required: %w[error] },
          errors: { type: :object, properties: { errors: { type: :array, items: { type: :string } } },
                    required: %w[errors] },
          person: person,
          ticket: {
            type: :object,
            description: "Customers receive tickets without team, tags, sla and first_responded_at.",
            properties: {
              number: { type: :integer },
              subject: { type: :string },
              status: { type: :string, enum: Ticket::STATUSES },
              priority: { type: :string, enum: Ticket::PRIORITIES },
              channel: { type: :string, enum: Ticket::CHANNELS },
              category: { type: :object, nullable: true,
                          properties: { id: { type: :integer }, name: { type: :string }, color: { type: :string } } },
              requester: { "$ref" => "#/components/schemas/person" },
              assignee: { allOf: [ { "$ref" => "#/components/schemas/person" } ], nullable: true },
              team: { type: :object, nullable: true, properties: { id: { type: :integer }, name: { type: :string } } },
              tags: { type: :array, items: { type: :string } },
              sla: {
                type: :object,
                properties: {
                  first_response_due_at: { type: :string, format: "date-time", nullable: true },
                  resolution_due_at: { type: :string, format: "date-time", nullable: true },
                  state: { type: :string, enum: %w[ok due_soon breached met] }
                }
              },
              first_responded_at: { type: :string, format: "date-time", nullable: true, description: "Staff only" },
              created_at: { type: :string, format: "date-time" },
              updated_at: { type: :string, format: "date-time" },
              last_activity_at: { type: :string, format: "date-time" },
              csat_score: { type: :integer, nullable: true },
              message_count: { type: :integer }
            },
            required: %w[number subject status priority channel requester created_at updated_at message_count]
          },
          ticket_detail: {
            allOf: [
              { "$ref" => "#/components/schemas/ticket" },
              { type: :object, properties: { description: { type: :string }, csat_comment: { type: :string, nullable: true } },
                required: %w[description] }
            ]
          }
        }
      },
      security: [ { session_cookie: [] } ],
      paths: {}
    }
  }
  config.openapi_format = :yaml
end
