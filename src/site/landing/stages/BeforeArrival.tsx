import { Icon, Initials, Parts, StageHead, Status, Whole } from '../parts'

/** Before arrival: Megan's one thread. The check-in details went out on schedule, she asks to check in early, Cabin's draft promises nothing and
 * waits for Send, and the host sets the new time. */
export function BeforeArrival() {
  return <section id="before-arrival" className="stage side arrival" aria-labelledby="before-arrival-title">
    <div className="s-wrap side-row">
      <StageHead id="before-arrival" eyebrow={[<Whole>Before arrival</Whole>, <Whole>Wed Oct 21 → Fri Oct 23</Whole>]} title={<>Every guest,<br />answered.</>}>
        Every stay, from any channel, and every guest email join one thread per guest. Texts join with your own Twilio number. Scheduled messages go out on time, and Cabin drafts the rest.
      </StageHead>
      <div className="arrival-art">
        <div className="card thread">
          <div className="thread-head">
            <Initials>MO</Initials>
            <div>
              <p className="thread-name">Megan Ortiz <span className="thread-channel">Email</span></p>
              <p className="thread-stay"><Parts of={['Lake Loft', <Whole>Oct 24–27</Whole>, <Whole>4 guests</Whole>]} /></p>
            </div>
          </div>
          <div className="thread-body">
            <p className="thread-auto"><Status tone="pine" /><Parts of={[<Whole>Wed 10:00 am</Whole>, <Whole>Check-in details</Whole>, <Whole><span className="muted">sent automatically</span></Whole>]} /></p>
            <p className="thread-time">Fri 7:18&nbsp;pm</p>
            <p className="bubble">Any chance we can check in early? We land at noon.</p>
            <div className="draft">
              <p className="draft-label"><Icon name="pencil" />Draft</p>
              <p className="draft-text">Hi Megan, Thanks for asking. The scheduled check-in is Sat, Oct&nbsp;24, 4&nbsp;pm. I will check whether your requested arrival is possible and confirm with you.</p>
              <p className="draft-actions"><span className="draft-send">Send</span><span className="draft-edit">Edit</span></p>
            </div>
          </div>
        </div>
        <p className="float-chip arrival-code"><Icon name="padlock" className="violet" /><Parts of={[<Whole>You set arrival to 2:00 pm</Whole>, <Whole>door code starts then</Whole>]} /></p>
        <p className="float-chip arrival-steps"><Status tone="amber" /><Parts of={[<Whole>Door code</Whole>, <Whole><span className="muted">sent when the home is ready</span></Whole>]} /></p>
      </div>
    </div>
  </section>
}
