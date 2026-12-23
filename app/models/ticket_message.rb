class TicketMessage < ApplicationRecord
  MAX_ATTACHMENTS = 5
  MAX_ATTACHMENT_SIZE = 5.megabytes
  # Files live in the database, whose free tier is small: what one demo sandbox
  # may hold, and all sandboxes together (each visitor can start several).
  SANDBOX_ATTACHMENT_BYTES = 20.megabytes
  DEMO_ATTACHMENT_BYTES = 100.megabytes
  # Images a browser can show without running anything, so no SVG.
  IMAGE_TYPES = %w[image/png image/jpeg image/gif image/webp image/bmp image/tiff image/heic image/heif image/avif].freeze
  INLINE_TYPES = [ *IMAGE_TYPES, "application/pdf" ].freeze
  # pdf, txt, csv, log, zip, docx, xlsx
  ALLOWED_TYPES = [
    *INLINE_TYPES,
    "text/plain", "text/csv", "text/x-log", "application/zip",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ].freeze

  has_many_attached :attachments

  belongs_to :ticket
  belongs_to :author, class_name: "User"

  scope :visible_to_customers, -> { where(internal: false) }
  scope :chronological, -> { order(:created_at, :id) }

  validates :body, presence: true, length: { maximum: TEXT_LIMIT }
  validate :author_belongs_to_the_tickets_organization
  validate :customers_cannot_write_notes
  validate :attachments_within_limits, if: -> { attachment_changes.key?("attachments") }
  validate :attachments_within_demo_budget, if: -> { attachment_changes.key?("attachments") }

  after_create :count_message
  after_destroy :uncount_message
  after_save { Ticket.refresh_search_vectors(ticket_id) if saved_change_to_body? || saved_change_to_internal? }
  after_destroy { Ticket.refresh_search_vectors(ticket_id) }

  def self.sandbox_attachment_budget
    Integer(ENV.fetch("DEMO_SANDBOX_ATTACHMENT_BYTES", SANDBOX_ATTACHMENT_BYTES))
  end

  def self.demo_attachment_budget
    Integer(ENV.fetch("DEMO_ATTACHMENT_BYTES", DEMO_ATTACHMENT_BYTES))
  end

  # The bytes stored for these organizations' messages; a file that sandboxes
  # share with the template counts once.
  def self.attachment_bytes(organizations)
    messages = joins(:ticket).where(tickets: { organization_id: organizations })
    attachments = ActiveStorage::Attachment.where(record_type: name, record_id: messages.select(:id))
    ActiveStorage::Blob.where(id: attachments.select(:blob_id)).sum(:byte_size)
  end

  private
    def author_belongs_to_the_tickets_organization
      return unless author && ticket
      return if author.organization_id == ticket.organization_id

      errors.add(:author, "must belong to the same organization")
    end

    def customers_cannot_write_notes
      errors.add(:internal, "notes are for staff only") if internal? && author && !author.staff?
    end

    # Content types are the ones Active Storage detected from the file's bytes and
    # name, not only what the client claimed.
    def attachments_within_limits
      blobs = attachments.map(&:blob)
      blobs.each { |blob| normalize_csv_type(blob) }

      errors.add(:base, "At most #{MAX_ATTACHMENTS} attachments") if blobs.size > MAX_ATTACHMENTS
      if blobs.any? { |blob| blob.byte_size > MAX_ATTACHMENT_SIZE }
        errors.add(:base, "Attachments must be 5 MB or smaller")
      end
      errors.add(:base, "File type not allowed") unless blobs.all? { |blob| ALLOWED_TYPES.include?(blob.content_type) }
    end

    # Demo sandboxes only: real organizations have no budget.
    def attachments_within_demo_budget
      organization = ticket&.organization
      return unless organization&.sandbox?

      added = attachments.map(&:blob).select(&:new_record?).sum(&:byte_size)
      budget = self.class.sandbox_attachment_budget
      if self.class.attachment_bytes(organization.id) + added > budget
        size = ActiveSupport::NumberHelper.number_to_human_size(budget)
        errors.add(:base, "This demo workspace has reached its #{size} attachment limit")
      elsif self.class.attachment_bytes(Organization.where(sandbox: true)) + added > self.class.demo_attachment_budget
        errors.add(:base, "The demo's shared attachment storage is full. Please try again later.")
      end
    end

    # Windows browsers label .csv files as Excel, and detection keeps that label.
    def normalize_csv_type(blob)
      return unless blob.content_type == "application/vnd.ms-excel" && blob.filename.extension.casecmp?("csv")

      blob.content_type = "text/csv"
    end

    def count_message
      Ticket.update_counters(ticket_id, **counter_changes(1))
    end

    def uncount_message
      Ticket.update_counters(ticket_id, **counter_changes(-1))
    end

    def counter_changes(delta)
      { messages_count: delta, public_messages_count: internal? ? 0 : delta }
    end
end
