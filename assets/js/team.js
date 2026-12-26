// Team page: renders the current team and the board emeritus from team.json.
// Each entry has group "current" or "emeritus"; label is the small grey line
// under the name; memoriam (a year) adds an "In memoriam" line.
const modal = document.querySelector('.team-modal')

function openBio(member) {
  document.getElementById('modal-name').textContent = member.name
  document.getElementById('modal-role').textContent =
    member.group === 'emeritus' ? 'Board Emeritus' : member.label
  document.getElementById('modal-bio').innerHTML = member.bio
  const link = document.getElementById('modal-link')
  link.innerHTML = ''
  if (member.link) {
    const a = document.createElement('a')
    a.href = member.link
    a.target = '_blank'
    a.rel = 'noopener'
    a.textContent = member.link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
    link.innerHTML = '<i class="fas fa-globe" aria-hidden="true"></i> '
    link.appendChild(a)
  }
  link.hidden = !member.link
  modal.classList.add('show')
  modal.querySelector('.close-button').focus()
}

function closeBio() {
  modal.classList.remove('show')
}

function currentCard(member) {
  const card = document.createElement('div')
  card.className = 'team-card'
  card.tabIndex = 0
  card.setAttribute('role', 'button')
  card.innerHTML = `
    <img src="${member.photo}" alt="${member.name}" />
    <h3>${member.name}</h3>
    <p class="team-role">${member.label}</p>
    <div class="team-location">
      <i class="fas fa-map-marker-alt"></i> ${member.location}
    </div>`
  return card
}

function emeritusCard(member) {
  const card = document.createElement('button')
  card.type = 'button'
  card.className = 'emeritus-card'
  card.innerHTML = `
    <img src="${member.photo}" alt="" />
    <span>
      <span class="em-name">${member.name}</span>
      <span class="em-meta">${member.label}</span>
      ${
        member.memoriam
          ? `<span class="em-memoriam">In memoriam, ${member.memoriam}</span>`
          : ''
      }
    </span>`
  return card
}

fetch('assets/json/team.json?v=4')
  .then((res) => res.json())
  .then((data) => {
    const current = document.getElementById('team-current')
    const emeritus = document.getElementById('team-emeritus')
    data.forEach((member) => {
      const isEmeritus = member.group === 'emeritus'
      const card = isEmeritus ? emeritusCard(member) : currentCard(member)
      card.addEventListener('click', () => openBio(member))
      card.addEventListener('keydown', (e) => {
        if (!isEmeritus && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          openBio(member)
        }
      })
      ;(isEmeritus ? emeritus : current).appendChild(card)
    })
  })

modal.addEventListener('click', (e) => {
  if (e.target === modal) closeBio()
})

const closeButton = document.querySelector('.close-button')
closeButton.addEventListener('click', closeBio)
closeButton.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') closeBio()
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeBio()
})
