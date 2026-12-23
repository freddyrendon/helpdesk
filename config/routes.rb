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
      post "portal/:org_slug/registrations", to: "registrations#create_customer"
      get "me", to: "me#show"
      get "config", to: "config#show"
      resource :organization, controller: "organization", only: %i[show update]
      resources :sla_policies, only: %i[index update]
      resources :automation_rules, only: %i[index show create update destroy] do
        patch :reorder, on: :collection
      end
      resources :users, only: %i[index show create update] do
        patch :deactivate, on: :member
      end

      post "tickets/bulk", to: "ticket_bulk#create", as: :tickets_bulk
      resources :tickets, param: :number, only: %i[index show create update],
                          constraints: { number: /\d+/ } do
        get :events, on: :member
        resources :messages, controller: "ticket_messages", only: %i[index create]
      end
      resources :teams, :categories, :tags, :saved_views, :canned_responses, only: %i[index create update destroy]
      post "canned_responses/:id/render", to: "canned_responses#fill"
      resources :notifications, only: :index do
        post :read, on: :collection
      end
      resources :outbound_emails, only: :index
    end
  end
end
