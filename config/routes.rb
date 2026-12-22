Rails.application.routes.draw do
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  namespace :api, defaults: { format: :json } do
    namespace :v1 do
      resource :session, only: %i[create destroy]
      post "registrations", to: "registrations#create"
      post "portal/:org_slug/registrations", to: "registrations#create_customer"
      get "me", to: "me#show"
      get "config", to: "config#show"
      resources :users, only: %i[index show create update] do
        patch :deactivate, on: :member
      end
    end
  end
end
