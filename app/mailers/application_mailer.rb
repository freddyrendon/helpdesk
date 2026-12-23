class ApplicationMailer < ActionMailer::Base
  default from: "notifications@helpdesk.example"
  layout "mailer"

  # Every message belongs to an organization (set @organization in the action):
  # the outbox files it there. The demo's template organization never emails.
  after_action :tag_message

  private
    def tag_message
      raise ArgumentError, "#{self.class.name}##{action_name} must set @organization" unless @organization

      headers[OutboxDelivery::ORGANIZATION_HEADER] = @organization.id.to_s
      headers[OutboxDelivery::MAILER_HEADER] = "#{mailer_name}##{action_name}"
      message.perform_deliveries = false if @organization.template?
    end

    # A link into the SPA, on the host mail links use.
    def app_url(path, **query)
      ActionDispatch::Http::URL.full_url_for(default_url_options.merge(path: path, params: query))
    end
end
