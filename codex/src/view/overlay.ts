import { sectors } from '../station/plan'
import type { Mission } from '../station/mission'
const node = (id: string) => document.getElementById(id)!
const text = (target: HTMLElement, value: string) => {
  if (target.textContent !== value) target.textContent = value
}
const visible = (target: HTMLElement, show: boolean) => {
  if (target.hidden === show) target.hidden = !show
}
const prompts = [
  'Right click to grab. Left click to launch.',
  'Set three striped blocks near the yellow lip. Jump over them when the ramp locks.',
  'Drop the blue drums into the water between the striped posts.',
  'Follow the arrows. Hold the cell against the amber socket.',
  'Dodge the red beam. Throw fuel drums or saws at armoured drones.',
]
const instructions = [
  'Practise with the gravity gun. Launch the wooden crate at the shutter to get inside.',
  'Use the concrete blocks to tip the loading ramp.',
  'Raise the platform with the blue drums.',
  'Route the power cell through the switchgear.',
  'Clear the spillway and reach the outlet.',
]
// Only write to the HUD when play changes what the player needs to see.
export class Overlay {
  private sector = node('sector')
  private mission = node('goal')
  private hint = node('hint')
  private notice = node('notice')
  private route = node('route')
  private health = node('health')
  private vitality = node('vitality')
  private meter = node('meter')
  private damage = node('hurt')
  private orders = node('orders')
  private current = -1
  private hp = -1
  private solved = false
  update(m: Mission) {
    const i = m.checkpoint
    if (i !== this.current) {
      this.current = i
      text(this.sector, '0' + (i + 1) + '   /   ' + sectors[i].toUpperCase())
      text(node('chapter'), sectors[i])
      text(node('summary'), instructions[i])
      text(node('section-id'), '0' + (i + 1))
      for (const [j, part] of [...this.route.children].entries())
        part.className = j < i ? 'passed' : j === i ? 'current' : ''
    }
    if (this.solved !== m.solved) {
      this.orders.classList.toggle('solved', m.solved)
      this.solved = m.solved
    }
    visible(this.health, i === 4)
    if (this.hp !== m.health) {
      this.hp = m.health
      text(this.vitality, String(m.health))
      this.meter.style.transform = 'scaleX(' + m.health / 100 + ')'
      this.health.classList.toggle('critical', m.health < 35)
    }
    text(this.mission, m.goal)
    text(this.hint, !m.solved && (m.stageTime > 23 || i === 0 || i === 4) ? prompts[i] : '')
    visible(this.notice, m.messageTime > 0 || m.dead > 0)
    if (!this.notice.hidden)
      text(this.notice, m.dead ? 'Signal lost  /  Restoring checkpoint' : m.message)
    const damage = String(m.dead ? 1 : Math.min(1, m.hurt * 2))
    if (this.damage.style.opacity !== damage) this.damage.style.opacity = damage
  }
}
