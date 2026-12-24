import "./game-guide.css";

/** ULT-110: obrázkový prehľad hry pre laikov. Podrobnosti ostávajú nižšie v sekciách. */
const CARDS: { img: string; title: string; text: string; tone?: string }[] = [
  { img: "/symbols/router.png?v=3", title: "TOČ A ZBIERAJ 8+", text: "Mriežka 6 × 5. Osem a viac rovnakých symbolov kdekoľvek = výhra." },
  { img: "/symbols/dacia.png", title: "TUMBLE", text: "Výherné symboly zmiznú, spadnú nové. Reťaz pokračuje, kým padá výhra." },
  { img: "/symbols/can-t2.webp", title: "PLECHOVKY", text: "Nesú násobič 2× až 500×. Viac plechoviek sa sčíta a vynásobí výhru." },
  { img: "/symbols/tv4ka.png", title: "4KA TV", text: "3 a viac televízorov = voľné točenia. Násobiče sa zbierajú počas celej série.", tone: "gold" },
  { img: "/symbols/park.svg", title: "ZÁSAH", text: "Výhry plnia HLÁSENIE. Keď je plné, príde ZÁSAH s bonusom k výhram." },
  { img: "/zbox/parcel.webp", title: "CASHBACK BONUS", text: "Plná lišta spustí KONTROLU, Ž-BOX, KOLESO alebo ZVRÁTENÉ KARTY." },
  { img: "/symbols/fttb-stat.png?v=fttb3", title: "LÍSTKY A JACKPOTY", text: "Parkovací lístok môže otvoriť jeden zo 4 spoločných jackpotov." },
  { img: "/symbols/fttb-ulica.png?v=fttb3", title: "TIKETY", text: "Úloha so vkladom: splň cieľ v limite točení a tiket vyplatí výhru." },
  { img: "/deck/packs/pack-paralen.webp", title: "ZOSTAVA", text: "9 kariet mení symboly a výplaty. Silnejšia Zostava = vyšší tier a vyššia stávka.", tone: "violet" },
  { img: "/deck/pharmacy/pharmacist-greet.webp", title: "DR. MAX BET", text: "Lekárnik predá balíčky, vykúpi kontraband a vydá Predpis.", tone: "green" },
  { img: "/deck/part-pokuta.webp", title: "KONTRABAND", text: "Dieliky z tiketov a bonusov. Vylepšujú karty Zostavy.", tone: "violet" },
  { img: "/intro-emblem-3d.webp", title: "REBRÍČEK", text: "ALL TIME HIGH, WEEKLY, DO VÝPLATY ĎALEKO a staré rekordy v LEGACY.", tone: "gold" },
];

const BONUS: { img: string; title: string; text: string }[] = [
  { img: "/symbols/park.svg", title: "KONTROLA", text: "Odkrývaj parkovacie miesta a zastav skôr, než trafíš odťah." },
  { img: "/zbox/parcel.webp", title: "Ž-BOX", text: "Otváraj balíky. Niektoré skrývajú výhru, iné kontraband." },
  { img: "/koleso/disc.webp", title: "KOLESO", text: "Zatoč kolesom nešťastia a zober, na čom zastane." },
  { img: "/zvratene/judge-pato.webp", title: "ZVRÁTENÉ KARTY", text: "Skladaj vety z kariet a presvedč porotu. Vo finále čaká Master veta." },
];

export function GameGuide({ onReplay }: { onReplay?: () => void }) {
  return (
    <div className="gg">
      {onReplay ? (
        <button type="button" className="gg-replay" onClick={onReplay}>
          <span aria-hidden="true">▶</span>
          <span>
            <b>SPUSTIŤ ÚVODNÝ NÁVOD ZNOVA</b>
            <small>krátke demo, tvoj kredit ani Zostava sa nezmenia</small>
          </span>
        </button>
      ) : null}
      <div className="gg-grid">
        {CARDS.map((c) => (
          <figure key={c.title} className={"gg-card" + (c.tone ? " is-" + c.tone : "")}>
            <img src={c.img} alt="" loading="lazy" />
            <figcaption>
              <b>{c.title}</b>
              <span>{c.text}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <h4 className="gg-h">ŠTYRI CASHBACK BONUSY</h4>
      <div className="gg-bonus">
        {BONUS.map((b) => (
          <figure key={b.title}>
            <img src={b.img} alt="" loading="lazy" />
            <figcaption>
              <b>{b.title}</b>
              <span>{b.text}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="gg-more">Podrobnosti a presné čísla nájdeš nižšie v sekciách. Každá sekcia má „Podrobnosti“ na rozkliknutie.</p>
    </div>
  );
}
