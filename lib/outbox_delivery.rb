# The production delivery method (`delivery_method = :outbox`): instead of
# sending, stores each message as an OutboundEmail for the in-app outbox.
# Mailers name the message's organization in the X-Helpdesk-Organization header
# (ApplicationMailer does this from @organization).
class OutboxDelivery
  ORGANIZATION_HEADER = "X-Helpdesk-Organization".freeze
  MAILER_HEADER = "X-Helpdesk-Mailer".freeze

  attr_reader :settings

  def initialize(settings)
    @settings = settings
  end

  def deliver!(mail)
    organization_id = mail[ORGANIZATION_HEADER]&.value
    raise ArgumentError, "Outbound mail must name its organization (#{ORGANIZATION_HEADER})" if organization_id.blank?

    OutboundEmail.create!(
      organization_id: organization_id,
      to: Array(mail.to).join(", "),
      subject: mail.subject.to_s,
      html_body: body_of(mail, "text/html"),
      text_body: body_of(mail, "text/plain"),
      mailer_action: mail[MAILER_HEADER]&.value
    )
  end

  private
    def body_of(mail, mime_type)
      part = mail.multipart? ? mail.all_parts.find { |p| p.mime_type == mime_type && !p.attachment? } : mail
      part.decoded if part&.mime_type == mime_type
    end
end
