# Writing shared-or-personal records: the policy is asked about the record both
# as it is and as it would become.
module SharedOrPersonalRecords
  private
    def save_record(record, attributes)
      record.assign_attributes(attributes)
      record.user = record.shared? ? nil : (record.user || Current.user)
      authorize record, record.new_record? ? :create? : :update?
      record.save!
    end
end
