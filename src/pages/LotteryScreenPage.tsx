import { Fireworks } from '../components/Fireworks'
import { Page } from '../components/Page'
import { WreathCount } from '../components/Wreath'
import { statusOf } from '../lib/api'
import { isFullscreenKey, toggleFullscreen, useAdminState, useKeydown, useTitle } from '../lib/hooks'

export default function LotteryScreenPage() {
  useTitle('Сугалааны дэлгэц')
  const { state } = useAdminState(2000, (error) => {
    if (statusOf(error) === 401) location.href = '/admin'
  })
  useKeydown((event) => {
    if (isFullscreenKey(event)) toggleFullscreen()
  })
  const taken = state?.lottery.members.filter((m) => m.number).length ?? 0
  return (
    <Page className="screen">
      <main>
        <section className="scan">
          <img className="logo" src="/logo.png" alt="Nasha Tech" />
          <p>Утасныхаа камераар уншуулж сугалааны дугаараа аваарай</p>
          <img className="qr" src={state?.lottery.qr} alt="Сугалааны дугаар авах хуудасны QR код" />
        </section>
        <section className="stage">
          <Fireworks active />
          <h1>Сугалааны дугаараа аваарай</h1>
          <div className="stage-body">
            <div className="live">
              <WreathCount count={taken} label="хүн авсан байна" />
              <p>Нэрээ сонгоод ширээгээ дарна уу</p>
            </div>
          </div>
        </section>
      </main>
      <button className="fullscreen" onClick={toggleFullscreen}>Бүтэн дэлгэц болгох</button>
    </Page>
  )
}
