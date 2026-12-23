# Ticket emails. Every action takes `ticket:` and `recipient:` params; replies
# also take `message:`. NotifyJob decides who receives what.
class TicketMailer < ApplicationMailer
  before_action do
    @ticket = params.fetch(:ticket)
    @recipient = params.fetch(:recipient)
    @organization = @ticket.organization
  end

  helper_method :ticket_url

  # To a staff member the ticket was assigned to.
  def assigned
    send_mail "[##{@ticket.number}] Assigned to you: #{@ticket.subject}"
  end

  # To the requester, with a staff member's public reply.
  def replied
    @message = params.fetch(:message)
    send_mail "Re: [##{@ticket.number}] #{@ticket.subject}"
  end

  # To the requester, when the ticket is solved.
  def solved
    send_mail "[##{@ticket.number}] Solved: #{@ticket.subject}"
  end

  # To a team member, about a new ticket nobody is assigned to.
  def new_ticket
    send_mail "[##{@ticket.number}] New ticket: #{@ticket.subject}"
  end

  private
    def send_mail(subject)
      mail to: email_address_with_name(@recipient.email, @recipient.name), subject: subject,
           from: email_address_with_name(self.class.default[:from], @organization.name)
    end

    # Staff open tickets in the agent app, customers in their organization's portal.
    def ticket_url
      path = @recipient.staff? ? "/app/tickets/#{@ticket.number}" : "/o/#{@organization.slug}/tickets/#{@ticket.number}"
      app_url(path)
    end
end
