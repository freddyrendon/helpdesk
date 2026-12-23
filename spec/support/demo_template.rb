# The demo template takes a few seconds to build, so groups that need it build
# it once, outside the per-example transactions, and purge it afterwards.
module DemoTemplateHelpers
  def self.included(group)
    group.before(:all) { @template = Demo::TemplateBuilder.call }
    group.after(:all) do
      Organization.where(template: true).or(Organization.where(sandbox: true)).find_each(&:purge!)
      # purge! leaves orphaned blobs to ActiveStorage::PurgeJob, which tests do not run.
      ActiveStorage::Blob.where.not(id: ActiveStorage::Attachment.select(:blob_id)).find_each(&:purge)
    end
  end

  attr_reader :template
end
