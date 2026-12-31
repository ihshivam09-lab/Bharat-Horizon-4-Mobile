# Bharat Horizon · Mobile & Android APK Edition

![Bharat Horizon — One Nation. One Horizon. Unlimited Speed.](public/og.jpg)

![Bharat Horizon — Main Menu & Sundarbans](public/screenshot-menu.png)

![Bharat Horizon — Gir Forest Gameplay](public/screenshot-gir.png)

**Developer:** **Shivam Raj**

### Play & Download
| Platform | Link |
| --- | --- |
| **Mobile Web (Live)** | https://bharathorizon4mobile.vercel.app |
| **Android APK (v1.0.3)** | [Download Signed `.apk`](https://github.com/ihshivam09-lab/Bharat-Horizon-4-Mobile/releases/download/v1.0.3/Bharat.Horizon.v.1.0.3.apk) |
| **All APK Releases** | https://github.com/ihshivam09-lab/Bharat-Horizon-4-Mobile/releases |
| **PC Web (Live)** | https://bharathorizon.vercel.app |
| **Windows PC Installer (v1.0.3)** | [Download Setup `.exe`](https://github.com/ihshivam09-lab/Bharat-Horizon/releases/download/v1.0.3/Bharat.Horizon.Setup.1.0.3.exe) |

**Bharat Horizon (Mobile Edition)** is a 3D WebGL & Capacitor Android car racing game built with **TypeScript** and **Three.js**, optimized for smooth mobile browser and Android APK gameplay in full-screen landscape mode.

---

## Features

### Mobile & Android APK Optimizations
- **Auto-Landscape Full-Screen:** Clean landscape wrapper with portrait rotation prompt and zero URL bar inside the Android APK.
- **3 Steering Modes:** Choose between **Touch Buttons**, **Tilt**, or **Steering Wheel** in Settings.
- **Performance Tuned:** Configurable Low / Medium / High graphics profiles, object-pooled traffic, and parallel asset loading.
- **Android APK Releases:** Automated signed release APK builds via GitHub Actions + Capacitor ([Releases](https://github.com/ihshivam09-lab/Bharat-Horizon-4-Mobile/releases)).

### 2 Distinct Maps
- **Map 1 · Sundarbans:** Scenic coastal forest, wooden bridges, lakeside bends, auto-roaming highway traffic, and slow-motion Accident View on heavy impacts.
- **Map 2 · Gir Forest:** 24 km multi-lane highway expedition featuring dynamic traffic, mechanical crash physics, and tyre wear.

### 6 Cars & Coin Progression (100% Free In-Game Economy)
Start with the free **Skyline GT-R R34** and earn in-game coins from races, exploration, and daily missions to unlock faster machines—no real-money payments:

| Car | Class | Top Speed | Unlock Price |
| --- | --- | --- | --- |
| **Skyline GT-R R34** | S1 · JDM Legend | 280 KM/H | **FREE Starter** |
| **Strale 82** | S1 · Classic Rally | 278 KM/H | 4,500 Coins |
| **Corsa 6S** | S1 · GT Twin-Turbo | 305 KM/H | 9,000 Coins |
| **Falco R** | S2 · V10 Track | 335 KM/H | 16,500 Coins |
| **McLaren MP4-21** | X · Formula V8 | 355 KM/H | 28,000 Coins |
| **Bugatti Bolide** | X · Hyper Track | 420 KM/H | 45,000 Coins |

### 5 Game Modes
1. **Free Roam** — Open-world exploration (`+15 Coins` every `1 km` driven).
2. **Checkpoint Sprint** — Point-to-point timed race through 10 glowing gates.
3. **Drift Challenge** — 2-minute slip-angle drift challenge with `1×–5×` multipliers.
4. **Traffic Dodge** — Endless highway rush with near-miss combos (`+250 PTS`).
5. **Time Trial** — Hit peak KM/H through 4 speed traps and beat the target time.

### Daily Missions (`Tasks` Tab) & Custom Music (`Music` Tab)
- **Daily Missions:** Complete 5 daily-resetting missions (`Road Warrior`, `Speed Demon`, `Drift King`, `Close Shave`, `Event Finisher`) for bonus coins.
- **Custom Audio Player:** Select any `MP3`, `WAV`, `OGG`, or `M4A` track from your phone to loop while driving (persisted in IndexedDB).

---

## Local Development

Built with **TypeScript**, **Three.js**, **Vite**, and **Capacitor**.

```bash
git clone https://github.com/ihshivam09-lab/Bharat-Horizon-4-Mobile.git
cd Bharat-Horizon-4-Mobile
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/` in your browser. Run `npm run build && npm test` to verify TypeScript compilation, production bundle, and all `246` automated tests.

---

## Developer & Links

- **Developer:** Shivam Raj
- **GitHub:** https://github.com/ihshivam09-lab
- **Instagram:** https://www.instagram.com/_ih_shivam_09/
- **Telegram:** https://t.me/ihshivam09

---

## License

Licensed under the [MIT License](LICENSE) © 2026 **Shivam Raj**.
