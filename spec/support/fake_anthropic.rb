# Stands in for Anthropic::Client, so specs never touch the network. Records
# each request and answers with `reply`: a text, or an exception to raise.
class FakeAnthropic
  Block = Struct.new(:type, :text)
  Response = Struct.new(:stop_reason, :content)

  attr_reader :requests
  attr_accessor :reply, :stop_reason

  def initialize(reply = "A reply from Claude", stop_reason: :end_turn)
    @reply = reply
    @stop_reason = stop_reason
    @requests = []
  end

  def beta = self
  def messages = self

  def create(params)
    requests << params
    raise reply if reply.is_a?(Exception)

    Response.new(stop_reason, [ Block.new(:thinking, nil), Block.new(:text, reply) ])
  end

  # The JSON the last request put in its user turn.
  def sent
    JSON.parse(requests.last.fetch(:messages).sole.fetch(:content))
  end
end
