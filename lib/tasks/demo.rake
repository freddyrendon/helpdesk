namespace :demo do
  desc "Purge and rebuild the demo template organization (sandboxes keep working)"
  task rebuild: :environment do
    organization = Demo::TemplateBuilder.call(rebuild: true)
    puts "Rebuilt #{organization.slug}: #{organization.tickets.count} tickets"
  end

  desc "Build the demo template organization unless it exists"
  task rebuild_if_missing: :environment do
    organization = Demo::TemplateBuilder.call
    puts "Demo template #{organization.slug} is ready"
  end
end
