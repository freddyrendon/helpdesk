# generates_token_for tokens (invitations, password resets) travel in URL paths.
# Rails' default verifier uses plain base64, whose "/" would break the route.
ActiveSupport.on_load(:active_record) do
  self.generated_token_verifier = ActiveSupport::MessageVerifier.new(
    Rails.application.key_generator.generate_key("active_record/token_for"), digest: "SHA256", url_safe: true
  )
end
