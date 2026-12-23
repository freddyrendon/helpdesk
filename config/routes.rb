Rails.application.routes.draw do
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # Mail sent in development, viewable in the browser.
  mount LetterOpenerWeb::Engine, at: "/letter_opener" if Rails.env.development?

  # OpenAPI document and Swagger UI.
  mount Rswag::Api::Engine => "/api-docs"
  mount Rswag::Ui::Engine => "/api-docs"

  namespace :api, defaults: { format: :json } do
    namespace :v1 do
      resource :session, only: %i[create destroy]
      resources :attachments, only: :show
      post "registrations", to: "registrations#create"
      post "demo", to: "demo#create"
      post "demo/switch", to: "demo#switch"
      post "portal/:org_slug/registrations", to: "registrations#create_customer"
      get "me", to: "me#show"
      resources :kb_articles, only: %i[index show create update destroy]
      resources :kb_categories, only: %i[index create update destroy]
      scope "portal/:org_slug", module: :portal, as: :portal do
        # Public help center.
        get "/", to: "kb#home", as: :home
        get "kb", to: "kb#index"
        get "kb/suggest", to: "kb#suggest"
        get "kb/:article_slug", to: "kb#show", as: :article
        post "kb/:article_slug/vote", to: "kb#vote", as: :article_vote
        # The signed-in customer's own tickets.
        resources :tickets, param: :number, only: %i[index show create], constraints: { number: /\d+/ } do
          post "messages", to: "messages#create", on: :member
          post "csat", to: "csat#create", on: :member
        end
      end
      get "config", to: "config#show"
      resource :organization, controller: "organization", only: %i[show update]
      resources :sla_policies, only: %i[index update]
      resources :automation_rules, only: %i[index show create update destroy] do
        patch :reorder, on: :collection
      end
      resources :users, only: %i[index show create update] do
        patch :deactivate, on: :member
        post :resend_invite, on: :member
      end
      # Unauthenticated: the emailed token, sent in the body, is the credential.
      post "invitations/lookup", to: "invitations#lookup"
      post "invitations/accept", to: "invitations#accept"
      post "passwords", to: "passwords#create"
      put "passwords", to: "passwords#update"
      namespace :directory do
        resources :users, only: :index
      end

      post "tickets/bulk", to: "ticket_bulk#create", as: :tickets_bulk
      resources :tickets, param: :number, only: %i[index show create update],
                          constraints: { number: /\d+/ } do
        get :events, on: :member
        resources :messages, controller: "ticket_messages", only: %i[index create]
        post "ai/summary", to: "/api/v1/ai#summary"
        post "ai/suggest_reply", to: "/api/v1/ai#suggest_reply"
      end
      resources :teams, :categories, :tags, :saved_views, :canned_responses, only: %i[index create update destroy]
      post "canned_responses/:id/render", to: "canned_responses#fill"
      resources :notifications, only: :index do
        post :read, on: :collection
      end
      resources :outbound_emails, only: :index
      resources :audit_events, only: :index
      resource :analytics, controller: "analytics", only: :show
      post "ai/triage", to: "ai#triage"
    end
  end

  # Every other page is the SPA's. Keep these last.
  server_paths = %r{\A/(api|api-docs|assets|cable|letter_opener|rails|up)([/.]|\z)}
  spa_page = lambda do |request|
    !request.path.match?(server_paths) && (request.format.html? || request.format == Mime::ALL)
  end
  root "spa#show"
  get "*path", to: "spa#show", constraints: spa_page, format: false
end
