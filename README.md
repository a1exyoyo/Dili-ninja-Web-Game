# 🥷 Dili Ninja

A vertical platformer browser game inspired by Doodle Jump. Jump from platform to platform, dodge obstacles, collect power-ups, and climb as high as you can!

## 🎮 Play

Open `index.html` in any modern browser, or play the deployed version at [dili-ninja.web.app](https://dili-ninja.web.app).

## ✨ Features

- **Procedurally generated platforms** — normal, moving, breakable, and disappearing types
- **Rocket boost power-up** — launch yourself skyward
- **Progressive difficulty** — gaps and hazards increase as you climb
- **Global leaderboard** — compete with other players (powered by Firebase)
- **Username system** — register a nickname and track your best score
- **Procedural audio** — original music and SFX generated via Web Audio API (no audio files!)
- **Dark / Light theme** toggle
- **Mobile-friendly** — touch controls and accelerometer support
- **Responsive design** — scales to any screen size

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Rendering | HTML5 Canvas |
| Logic | Vanilla JavaScript |
| Styling | CSS3 |
| Backend | Firebase Firestore (leaderboard & usernames) |
| Audio | Web Audio API (procedural synthesis) |
| Hosting | Firebase Hosting |

## 🚀 Run Locally

No build step required — just open the file:

```bash
# Clone the repo
git clone https://github.com/a1exyoyo/dili-ninja.git
cd dili-ninja

# Open in browser
start index.html        # Windows
open index.html         # macOS
xdg-open index.html     # Linux
```

## 📁 Project Structure

```
├── index.html          # Main HTML page
├── style.css           # All styles & animations
├── game.js             # Game engine, rendering, audio, Firebase integration
├── favicon.svg         # Browser tab icon
├── firebase.json       # Firebase Hosting config
├── firestore.rules     # Firestore security rules
└── .firebaserc         # Firebase project alias
```

## 📄 License

MIT
