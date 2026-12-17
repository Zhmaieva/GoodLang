import IonicText from "../IonicText.jsx";
import handPict from "../../../public/handPict.PNG";
import marathonPict from "../../../public/marathon-img.png";
import hand2 from "../../../public/hand2.PNG";
import hand1 from "../../../public/hand1.PNG";
import hand3 from "../../../public/hand3.PNG";
import { useNavigate } from "react-router-dom";
import TermsOfUseModal from "../subscription/TermsOfUseModal.jsx";
import React, { useEffect, useRef, useState } from "react";
import { callAccountVerifyApi, callSendPromoCodeApi } from "../../services/api.js";
import { ACTION_TYPES } from "../../utils/constants.js";
import { Button } from "../Buttons.jsx";

export default function LandingPageMarathon({ theme }) {
    const navigate = useNavigate();

    const [email, setEmail] = useState("");
    const [sending, setSending] = useState(false);
    const [msg, setMsg] = useState("");
    const [touOpen, setTouOpen] = React.useState(false);

    const [ctaLoading, setCtaLoading] = useState(false);

    // "Як працює" chart animation
    const scaleRef = useRef(null);
    const [scaleVisible, setScaleVisible] = useState(false);

    const hasScrolledRef = useRef(false);

    const startFreeDay1 = async () => {
        try {
            setCtaLoading(true);
            await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_MARATHON_START_USING);
            setTimeout(() => navigate("/"), 150);
        } finally {
            setCtaLoading(false);
        }
    };

    const scrollTo = async (id) => {
        if (id === 'why') {
            await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_MARATHON_WHY);
        }

        if (id === 'price') {
            await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_MARATHON_PRICE);
        }

        if (id === 'inside') {
            await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_MARATHON_WHATS_INSIDE);
        }

        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    }

    useEffect(() => {
        setTimeout(async () => {
            await callAccountVerifyApi(ACTION_TYPES.LANDING_WAIT_3_SECONDS);
        }, 3000);

        setTimeout(async () => {
            await callAccountVerifyApi(ACTION_TYPES.LANDING_WAIT_10_SECONDS);
        }, 10000);

        setTimeout(async () => {
            await callAccountVerifyApi(ACTION_TYPES.LANDING_WAIT_20_SECONDS);
        }, 20000);
    }, []);

    useEffect(() => {
        const onScroll = async () => {
            if (!hasScrolledRef.current) {
                hasScrolledRef.current = true;
                await callAccountVerifyApi(ACTION_TYPES.LANDING_SCROLL_START);
            }
        };

        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    // Animate the scale bars when user scrolls to the chart
    useEffect(() => {
        const el = scaleRef.current;
        if (!el) return;

        const obs = new IntersectionObserver(
            (entries) => {
                const first = entries[0];
                if (first?.isIntersecting) setScaleVisible(true);
            },
            { threshold: 0.35 }
        );

        obs.observe(el);
        return () => obs.disconnect();
    }, []);

    // const submitEmail = async () => {
    //     const v = String(email || "").trim();
    //     if (!/^\S+@\S+\.\S+$/.test(v)) {
    //         setMsg("Введіть правильний імейл");
    //         return;
    //     }
    //     try {
    //         setSending(true);
    //         setMsg("");
    //         await callAccountVerifyApi(ACTION_TYPES.BUTTON_CLICK_MARATHON_PROMO_REQUEST);
    //         await callSendPromoCodeApi({ email: v });
    //         setMsg("Готово! Ми відправили промо код на вказану адресу.");
    //         setEmail("");
    //     } catch {
    //         setMsg("Ой, помилка... Ми вже її виправляємо.");
    //     } finally {
    //         setSending(false);
    //     }
    // };

    return (
        <>
            <style>{`/* =========================
   RESET + TOKENS
========================= */
* { box-sizing: border-box; }

:root{
  --bg: #f7f7f5;
  --accent: #ebf2e1;
  --ink: #000;
  --text: #111;
  --muted: rgba(0,0,0,0.88);

  --card-bg: #fff;
  --shadow: 0 4px 0 var(--ink);
  --shadow-btn: 0 3px 0 var(--ink);
  --border: 2px solid var(--ink);

  --radius: 14px;
  --container: 1100px;
  --heroCard: 520px;

  --font: var(--font-family-base);
  --font-soft: var(--font-family-base);
}

html, body{
  margin: 0;
  padding: 0;
  width: 100%;
  min-height: 100%;
  overflow-y: auto;
  font-family: var(--font);
}

html{ scroll-behavior: smooth; }

/* =========================
   LAYOUT
========================= */
.divider{
  width: 100%;
  height: 2px;
  background: var(--ink);
}

.section{
  width: 100%;
  background: var(--bg);
  display: flex;
  justify-content: center;
  padding: 26px 16px;
}

.sectionInner,
.ctaInner{
  width: min(var(--container), 100%);
}

/* =========================
   HERO
========================= */
.landing{
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: 100vw;
  min-height: 100vh;
  overflow: hidden;
}

/* left hero */
.left{
  background: #f24f13;
  padding: 56px 48px;
  display: flex;
  align-items: center;
}
.textBlock{ max-width: 580px; }

.title{
  margin: 0;
  font-size: clamp(24px, 6vw, 44px);
  line-height: 1.05;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text);
}
.title em{
  font-family: var(--font-soft);
  font-style: italic;
  font-weight: 200;
}

.subtitle{
  margin: 16px 0 0 0;
  font-family: var(--font-soft);
  font-size: 16px;
  line-height: 1.35;
  font-weight: 300;
  color: var(--bg);
  max-width: 560px;
}

.badgeRow{
  margin-top: 18px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.pill{
  border: var(--border);
  box-shadow: var(--shadow-btn);
  border-radius: 999px;
  background: rgba(255,255,255,0.25);
  padding: 8px 12px;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 13px;
}

/* right hero */
.right{
  position: relative;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: clamp(84px, 10vw, 120px) 24px 24px 24px;
}

/* top nav */
.topNav{
  position: absolute;
  top: 24px;
  right: 32px;
  display: flex;
  gap: 20px;
  z-index: 3;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.topNavBtn{
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  font-family: var(--font-soft);
  color: var(--text);
  text-decoration: underline;
  text-underline-offset: 5px;
  text-decoration-thickness: 1px;
  opacity: 0.85;
  white-space: nowrap;
}
.topNavBtn:hover{ opacity: 1; }
.topNavBtn:focus-visible{
  outline: 2px solid rgba(0,0,0,0.3);
  outline-offset: 4px;
}

/* hero stack (card + hand) */
.heroStack{
  width: min(var(--heroCard), 92vw);
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

/* hero card */
.heroCard{
  width: 100%;
  border: var(--border);
  box-shadow: var(--shadow);
  background: var(--card-bg);
  padding: 22px;
}

.heroCardTitle{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 18px;
  letter-spacing: 0.2px;
}
.heroCardText{
  margin: 10px 0 0 0;
  font-family: var(--font-soft);
  font-weight: 300;
  line-height: 1.35;
  font-size: 15px;
  color: #1c1c1a;
}

.miniList{
  margin: 12px 0 0 0;
  padding: 0 0 0 18px;
  font-family: var(--font-soft);
  font-weight: 300;
  color: #1c1c1a;
  line-height: 1.35;
  font-size: 14px;
}
.miniList li{ margin: 6px 0; }

.noticeLine{
  margin-top: 10px;
  font-family: var(--font-soft);
  font-weight: 800;
  font-size: 13px;
  color: #1c1c1a;
  opacity: 0.9;
}

/* hand under card */
.handPointerWrap{
  width: 100%;
  margin-top: 8px;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.handPointer{
  width: 74px;
  height: auto;
}

/* =========================
   BUTTONS
========================= */
.primaryBtn,
.secondaryBtn{
  border: var(--border);
  border-radius: var(--radius);
  padding: 12px 18px;
  font-family: var(--font-soft);
  font-weight: 800;
  cursor: pointer;
  transition: transform 120ms ease, box-shadow 120ms ease, background 120ms ease, opacity 120ms ease;
  box-shadow: var(--shadow-btn);
  user-select: none;
  font-size: 14px;
}

.primaryBtn{
  background: var(--dark, #1c1c1a);
  color: #fff;
}
.secondaryBtn{
  background: #fff;
  color: var(--text);
}

.primaryBtn:hover,
.secondaryBtn:hover{
  transform: translateY(-1px);
  box-shadow: 0 5px 0 var(--ink);
}
.primaryBtn:active,
.secondaryBtn:active{
  transform: translateY(3px);
  box-shadow: 0 1px 0 var(--ink);
}
.primaryBtn:disabled,
.secondaryBtn:disabled{
  opacity: 0.65;
  cursor: not-allowed;
  transform: none;
  box-shadow: var(--shadow-btn);
}
.heroBtns{
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}
.heroBtns > button{ width: 100%; }

/* =========================
   SECTION: TEXT
========================= */
.sectionTitle{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 26px;
  letter-spacing: -0.01em;
}
.sectionLead{
  margin: 10px 0 0 0;
  font-family: var(--font-soft);
  font-weight: 300;
  font-size: 16px;
  line-height: 1.45;
  color: #1c1c1a;
  max-width: 860px;
}

/* =========================
   FEATURES
========================= */
.featuresGrid{
  margin-top: 26px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 22px;
}

.featureCard{
  border: var(--border);
  box-shadow: var(--shadow);
  background: var(--card-bg);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 170px;
}

.featureIconRow{
  display: flex;
  align-items: center;
  gap: 10px;
}
.featureIcon{
  height: 42px;
  width: 42px;
  object-fit: contain;
}
.featureTitle{
  font-weight: 900;
  font-size: 16px;
  font-family: var(--font-soft);
}
.featureText{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 300;
  font-size: 15px;
  line-height: 1.35;
  color: #1c1c1a;
}

/* =========================
   HOW
========================= */
.scaleWrap{
  border: var(--border);
  box-shadow: var(--shadow);
  background: var(--card-bg);
  padding: 18px;
  margin-top: 18px;
}

.scaleTitle{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 16px;
}

.scaleIntro{
  margin: 8px 0 0 0;
  font-family: var(--font-soft);
  font-weight: 300;
  line-height: 1.35;
  color: #1c1c1a;
  font-size: 14px;
}

.scaleRows{ margin-top: 14px; display: grid; gap: 14px; }

.scaleRow{
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 14px;
  align-items: center;
}

.scaleLabel{
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 14px;
  line-height: 1.2;
}

.scaleSub{
  margin-top: 4px;
  font-family: var(--font-soft);
  font-weight: 300;
  font-size: 12px;
  line-height: 1.25;
  opacity: 0.75;
}

.scaleTrack{
  position: relative;
  height: 24px;
  border: var(--border);
  border-radius: 999px;
  box-shadow: var(--shadow-btn);
  background: #ffffff;
  overflow: hidden;
}

.scaleFill{
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  width: 0;
  background: var(--accent);
  transition: width 900ms cubic-bezier(0.16, 1, 0.3, 1);
}

.scaleValue{
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  right: 10px;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 12px;
  color: var(--ink);
  opacity: 0.85;
}

.scaleLinks{
  font-family: var(--font-soft);
  font-weight: 300;
  font-size: 13px;
  line-height: 1.4;
  color: #1c1c1a;
  opacity: 0.85;
}

.scaleLinks a{
  color: var(--ink);
  text-decoration: none;
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
}

.scaleOutro{
  margin-top: 10px;
  opacity: 0.8;
}

.howGrid{
  margin-top: 26px;
  display: grid;
  grid-template-columns: 1.1fr 0.9fr;
  gap: 22px;
  align-items: start;
}

.stepsCard{
  border: var(--border);
  box-shadow: var(--shadow);
  background: var(--card-bg);
  padding: 18px;
}

.step{
  display: grid;
  grid-template-columns: 34px 1fr;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid rgba(0,0,0,0.12);
}
.step:last-child{ border-bottom: none; }

.stepNum{
  width: 30px;
  height: 30px;
  border: var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow-btn);
  display: grid;
  place-items: center;
  font-family: var(--font-soft);
  font-weight: 900;
  background: var(--bg);
}

.stepTitle{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 15px;
}
.stepText{
  margin: 6px 0 0 0;
  font-family: var(--font-soft);
  font-weight: 300;
  line-height: 1.35;
  color: #1c1c1a;
  font-size: 14px;
}

.videoBox{
  border: var(--border);
  box-shadow: var(--shadow);
  background: #000;
  width: 100%;
  border-radius: var(--radius);
  overflow: hidden;
  display: flex;
}
.videoBox img{
  width: 100%;
  height: auto;
  display: block;
}

.howVideo{
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* =========================
   PRICING: COMPARISON TABLE
========================= */
.compareTitle{
  margin: 0 0 10px 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 15px;
}

.compareWrap{
  width: 100%;
  overflow-x: hidden;
  border: var(--border);
  box-shadow: var(--shadow-btn);
  border-radius: var(--radius);
}

.compareTable{
  width: 100%;
  border-collapse: collapse;
  background: #fff;
  font-family: var(--font-soft);
}

.compareTable th,
.compareTable td{
  width: 25%;
  border-bottom: 1px solid rgba(0,0,0,0.14);
  padding: 12px 6px;
  text-align: left;
  vertical-align: top;
  font-size: clamp(.65rem, 2vw, 1rem);
  line-height: 1.25;
}

.compareTable th{
  background: var(--accent);
  font-weight: 900;
  border-bottom: 2px solid rgba(0,0,0,0.35);
}

.compareTable td:last-child{
  font-weight: 800;
}

.compareTable td:first-child{
  font-weight: 800;
}

.rowWhite{ background: #fff; }
.rowOrange{ 
background: #ebf2e1;
color: #fff;
}

.tick{
  font-weight: 900;
}
.dim{
  opacity: 0.8;
}

.hint-text {
  font-size: 0.7em;
}

/* =========================
   MODES / TESTIMONIALS / CTA / FOOTER / RESPONSIVE
   (unchanged)
========================= */
.modesGrid{
  margin-top: 26px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 22px;
}
.modeCard{
  border: var(--border);
  box-shadow: var(--shadow);
  background: var(--card-bg);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.modeBadge{
  display: inline-flex;
  align-self: flex-start;
  border: var(--border);
  box-shadow: var(--shadow-btn);
  border-radius: 999px;
  padding: 7px 10px;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 13px;
  background: var(--bg);
}
.modeTitle{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 16px;
}
.modeText{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 300;
  line-height: 1.35;
  color: #1c1c1a;
}

.testimonialsGrid{
  margin-top: 26px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 22px;
}
.quoteCard{
  border: var(--border);
  box-shadow: var(--shadow);
  background: var(--card-bg);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.quote{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 300;
  font-size: 15px;
  line-height: 1.35;
  color: #1c1c1a;
}
.quoteAuthor{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 13px;
  opacity: 0.9;
}

/* =========================
   CTA
========================= */
.ctaSection{
  background: var(--bg);
  display: flex;
  justify-content: center;
  padding: 56px 16px;
  text-align: left;
}
.ctaContent{
  width: 100%;
  max-width: var(--container);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.ctaTitle{
  margin: 0;
  font-family: var(--font-soft);
  font-weight: 900;
  font-size: 26px;
}
.ctaTitle em{ font-style: italic; font-weight: 200; }
.ctaSubtitle{
  margin: 0;
  font-size: 16px;
  opacity: 0.85;
  font-family: var(--font-soft);
  font-weight: 300;
  max-width: 900px;
}

.ctaButtons{
  display: flex;
  width: 100%;
  gap: 10px;
  align-items: stretch;
}
.ctaButtons > button{ flex: 1; }

.promoRow{
  display: flex;
  gap: 12px;
  width: 100%;
  align-items: stretch;
}

.emailInput{
  padding: 12px 14px;
  font-family: var(--font-soft);
  font-weight: 800;
  border: 1px solid var(--ink);
  border-radius: var(--radius);
  box-shadow: var(--shadow-btn);
  flex: 1;
  min-width: 0;
  font-size: 16px;
}
.emailInput:focus{ outline: none; }
.emailInput:focus-visible{
  outline: 1px solid rgba(0,0,0,0.35);
  outline-offset: 3px;
}
.promoBtnOrange{
  background: var(--accent);
  color: var(--ink);
  border: var(--border);
  height: 100%;
}
.hint-text {
  font-size: 0.7em; /* або 13px / 14px */
}

/* =========================
   FOOTER
========================= */
.footer{
  width: 100%;
  background: var(--accent);
  display: flex;
  justify-content: center;
  padding: 14px 16px;
  border-top: 2px solid var(--ink);
}
.footerInner{
  width: min(var(--container), 100%);
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-family: var(--font-soft);
  color: var(--ink);
}
.footerLeft{ opacity: 0.9; }
.footerLink{
  font-weight: 800;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.footerLink:hover{ opacity: 0.8; }
.plainLink{
  color: inherit;
  text-decoration: none;
}

@media (max-width: 1050px){
  .featuresGrid{ grid-template-columns: repeat(1, 1fr); }
  .scaleRow{ grid-template-columns: 1fr; gap: 10px; }
  .howGrid{ grid-template-columns: 1fr; }
  .modesGrid{ grid-template-columns: 1fr; }
  .testimonialsGrid{ grid-template-columns: 1fr; }
}

@media (max-width: 1150px){
  .divider{display:none}
  .landing{ grid-template-columns: 1fr; }
  .right{
    align-items: center;
    padding: 72px 16px 24px 16px;
  }
  .topNav{
    right: 18px;
    left: 18px;
    justify-content: space-between;
    gap: 12px;
  }
  .handPointer{ width: 64px; }
  .desktop{display: none}
}

@media (min-width: 1150px){
  .mobile{display: none}
}

@media (max-width: 600px){
  .left{ padding: 44px 18px; }
  .promoRow{ flex-direction: column; }
  .ctaButtons{ flex-direction: column; }
  .footerInner{ flex-direction: column; align-items: flex-start; gap: 6px; }
}
      `}</style>

            {/* HERO */}
            <section className="landing">
                <div className="left" style={{zIndex: 10}}>
                    <div className="textBlock">
                        <h1 className="title">
                            ➤ марафон англійської<br/>
                            ➤ 7 днів навчання<br/>
                            ➤ 7 правил граматики<br/>
                            <em class="hint-text">Пропуск дня = кінець марафону.<br/>
                                Стартуй знову в наступному циклі.</em>
                        </h1>

                        <p className="subtitle">
                            Інтенсив англійської 7 днів поспіль <IonicText>{"→"}</IonicText> відпрацьовуєш grammar до автомату
                        </p>
                    </div>
                </div>

                <div className="handPointerWrap mobile" style={{
                    position: "absolute",
                    rotate: '180deg',
                    top: window.innerWidth < 400 ? '25vh' : '40vh',
                    left: '-40px',
                    zIndex: 9
                }}>
                    <img src={handPict} className="handPointer" alt=""/>
                </div>

                <div className="right">
                    <div className="topNav">
                        <Button className="topNavBtn" onClick={() => scrollTo("inside")}>
                            What’s included
                        </Button>
                        <Button className="topNavBtn" onClick={() => scrollTo("why")}>
                            How it works
                        </Button>
                        <Button className="topNavBtn" onClick={() => scrollTo("price")}>
                            Pricing
                        </Button>
                    </div>

                    <div className="heroStack">
                        <div className="heroCard">
                            <p className="heroCardText">
                                <strong style={{fontSize: "2rem", fontWeight: 800}}>Це складно,</strong>
                                <br/>
                                <strong style={{fontSize: "2rem", fontWeight: 800}}>проте дієво</strong>
                            </p>
                            <p className="heroCardText">
                                <strong style={{fontWeight: 800}}>Марафон</strong> побудований як “наростаюча хвиля”:
                                щодня новий набір речень підібраних під <strong style={{fontWeight: 800}}>твій
                                рівень</strong>.
                            </p>
                            <ul className="miniList">
                                <li><strong style={{fontWeight: 800}}>День 1</strong> <IonicText>{"→"}</IonicText> Оцінка рівня + Правило 1</li>
                                <li><strong style={{fontWeight: 800}}>День 2</strong> <IonicText>{"→"}</IonicText> Правило 2 + повторення
                                    попередніх
                                </li>
                                <li>…</li>
                                <li><strong style={{fontWeight: 800}}>День 7</strong> <IonicText>{"→"}</IonicText> Правило 7 + мікс з попередніх
                                    правил
                                </li>
                            </ul>

                            <div className="heroBtns">
                                <Button className="primaryBtn" onClick={startFreeDay1} disabled={ctaLoading}>
                                    {"Assess my level and start"}
                                </Button>
                                <Button className="secondaryBtn" onClick={() => scrollTo("why")}>
                                    How does it work?
                                </Button>
                            </div>
                        </div>

                        <div className="handPointerWrap desktop" style={{}}>
                            <img src={handPict} className="handPointer" alt=""/>
                        </div>
                    </div>
                </div>
            </section>

            <div className="divider"/>

            <section className="section" id="why">
                <div className="sectionInner">
                    {/* SCALE CHART */}
                    <h2 className="sectionTitle">Вчися продуктивно</h2>
                    <div className="scaleWrap" ref={scaleRef}>
                        <div className="scaleTitle">Ефективність форм завдань (по шкалі від 1 до 10)</div>
                        {(() => {
                            const items = [
                                {
                                    label: "Читання / аудіювання",
                                    sub: "Тренує лише сприйняття інформації",
                                    value: 3,
                                    opacity: .55
                                },
                                {
                                    label: "Механічні завдання (пропуски/поєднання)",
                                    sub: "Практика у штучних рамках без прикладної складової",
                                    value: 5,
                                    opacity: .65
                                },
                                {
                                    label: "Комунікація (розмова, письмо)",
                                    sub: "Зосередження на загальному значенні, з оминанням точного перекладу",
                                    value: 7,
                                    opacity: .75
                                },
                                {
                                    label: "Переклад з фідбеком",
                                    sub: "Вміння чітко формулювати думки і будувати речення",
                                    value: 9,
                                    opacity: 1
                                },
                            ];

                            return (
                                <div className="scaleRows">
                                    {items.map((it) => (
                                        <div className="scaleRow" style={{
                                            opacity: it.opacity
                                        }} key={it.label}>
                                            <div>
                                                <div className="scaleLabel">{it.label}</div>
                                                <div className="scaleSub">{it.sub}</div>
                                            </div>

                                            <div className="scaleTrack" aria-label={`${it.label}: ${it.value}/10`}>
                                                <div
                                                    className="scaleFill"
                                                    style={{width: scaleVisible ? `${Math.max(0, Math.min(10, it.value)) * 10}%` : "0%"}}
                                                />
                                                <div className="scaleValue">{it.value}/10</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            );
                        })()}
                    </div>

                    <p className="sectionLead" style={{marginTop: 20}}>
                        <strong style={{fontWeight: 800}}>Переклад тексту є найефективнішою формою навчання.</strong> Не
                        вір на слово, переконайся:
                    </p>
                    <div className="scaleLinks">
                        <div style={{marginTop: 6, display: "flex", flexWrap: "wrap", gap: 10}}>
                            <a
                                className="secondaryBtn"
                                href="https://www.cambridge.org/core/services/aop-cambridge-core/content/view/896AFFA93A6703A70E22C0187E3C34CB/S026144482200012Xa.pdf/rod-elliss-essential-bookshelf-focus-on-form.pdf"
                                target="_blank"
                                rel="noreferrer"
                            >
                                Ellis — focus on form
                            </a>
                            <a
                                className="secondaryBtn"
                                href="http://psychnet.wustl.edu/memory/wp-content/uploads/2018/04/Roediger-Karpicke-2006_PPS.pdf"
                                target="_blank"
                                rel="noreferrer"
                            >
                                Delayed post-tests — retention
                            </a>
                            <a
                                className="secondaryBtn"
                                href="https://onlinelibrary.wiley.com/doi/10.1111/0023-8333.00136"
                                target="_blank"
                                rel="noreferrer"
                            >
                                Norris & Ortega — effect sizes
                            </a>
                            <a
                                className="secondaryBtn"
                                href="https://www.hpu.edu/research-publications/tesol-working-papers/2017/2017-new-with-metadata/06pannellpartschfuller_output.pdf"
                                target="_blank"
                                rel="noreferrer"
                            >
                                Swain — output / form–meaning
                            </a>
                        </div>

                        <div className="sectionLead">
                            Саме тому в марафоні <strong style={{fontWeight: 800}}>переклад + фідбек</strong> +
                            щоденне повторення. <strong style={{fontWeight: 800}}>Це незвично, це непросто, але це
                            працює.</strong>
                        </div>
                    </div>

                </div>
            </section>

            {/* HOW */}
            <section className="section" id="how">
                <div className="sectionInner">
                    <h2 className="sectionTitle">Як працює марафон</h2>
                    <p className="sectionLead">
                        Ти не просто “робиш” якісь завдання. Ти перекладаєш, з української на англійську — і
                        відпрацьовуєш кожне правило на практиці поки не запамʼятаєш як правильно.
                    </p>

                    <div className="howGrid">

                        <div className="stepsCard">
                            <div className="step">
                                <div className="stepNum">1</div>
                                <div>
                                    <p className="stepTitle">День 1</p>
                                    <p className="stepText">Оцінка рівня і правило #1: <strong
                                        style={{fontWeight: 800}}>16+ речень</strong> для перекладу</p>
                                </div>
                            </div>

                            <div className="step">
                                <div className="stepNum">2</div>
                                <div>
                                    <p className="stepTitle">День 2</p>
                                    <p className="stepText">Правило #2: <strong style={{fontWeight: 800}}>16+
                                        речень</strong> і
                                        повторення</p>
                                </div>
                            </div>

                            <div className="step">
                                <div className="stepNum">…</div>
                                <div>
                                    <p className="stepTitle">Дні 4–7</p>
                                    <p className="stepText">Нове правило + мікс попередніх</p>
                                </div>
                            </div>

                            <div style={{marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap"}}>
                                <Button className="primaryBtn" onClick={startFreeDay1} disabled={ctaLoading}>
                                    {"Assess my level and start"}
                                </Button>
                                <Button className="secondaryBtn" onClick={() => scrollTo("price")}>
                                    Pricing and terms
                                </Button>
                            </div>
                        </div>


                        <div className="videoBox">
                            {/* Replace with your marathon preview video if you have one */}
                            <img
                                src={marathonPict}
                            />
                        </div>
                    </div>
                </div>
            </section>

            {/* INSIDE */}
            <section className="section" id="inside">
                <div className="sectionInner">
                    <h2 className="sectionTitle">Що всередині марафону</h2>
                    <p className="sectionLead">
                        Кожен день — від 16 до 34 речень на переклад з української на англійську. Миттєвий фідбек по помилкам.
                        Також додаткова практика там, де часто помиляєшся: маєш закрити прогалини до дедлайну. Після
                        виконання завдань, можеш тренуватися скільки завгодно до кінця дня у вільному режимі.
                    </p>

                    <div className="featuresGrid">
                        <div className="featureCard">
                            <div className="featureIconRow">
                                <img src={hand3} className="featureIcon" alt=""/>
                                <div className="featureTitle">Вивчені правила</div>
                            </div>
                            <p className="featureText">
                                По 1 новому правилу щодня - кожне має бути надійно вивчене, інакше вибуваєш з марафону.
                            </p>
                        </div>

                        <div className="featureCard">
                            <div className="featureIconRow">
                                <img src={hand1} className="featureIcon" alt=""/>
                                <div className="featureTitle">Практика перекладу</div>
                            </div>
                            <p className="featureText">
                                Українська <IonicText>{"→"}</IonicText> англійська. Миттєвий фідбек і пояснення “чому так”, щоб помилка більше не
                                повторювалась.
                            </p>
                        </div>

                        <div className="featureCard">
                            <div className="featureIconRow">
                                <img src={hand2} className="featureIcon" alt=""/>
                                <div className="featureTitle">Повторення щодня</div>
                            </div>
                            <p className="featureText">
                                Кожен наступний день містить короткий мікс попередніх правил — інтервальна методика з
                                доведеною ефективністю.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/*PRICE + TERMS */}
            <section className="section" id="price">
                <div className="sectionInner">
                    <h2 className="sectionTitle">Скільки це коштує</h2>

                    <div style={{ marginTop: 18 }} className="stepsCard">
                        {/* ✅ NEW: Comparison table at the top */}
                        <p className="compareTitle">Порівняння цін і можливостей</p>

                        <div className="compareWrap" style={{

                        }} aria-label="comparison table">
                            <table className="compareTable">
                                <thead style={{backgroundColor: "rosybrown"}}>
                                <tr>
                                    <th></th>
                                    <th>Посібник</th>
                                    <th>Репетитор</th>
                                    <th>GoodLang</th>
                                </tr>
                                </thead>
                                <tbody>
                                <tr className="rowWhite">
                                    <td><span className="dim">Стартова Pricing</span></td>
                                    <td><span className="dim">від 600₴</span></td>
                                    <td><span className="dim">від 250₴ за годину</span></td>
                                    <td><span className="dim">безкоштовно*</span></td>
                                </tr>
                                <tr className="rowWhite">
                                    <td><span className="dim">Інтенсив</span></td>
                                    <td><span className="dim">відсутній</span></td>
                                    <td><span className="dim">від 750₴ / 3 години щотижня</span></td>
                                    <td><span className="dim">500₴ за тиждень марафону 24/7</span></td>
                                </tr>
                                <tr className="rowWhite">
                                    <td><span className="dim">Контроль</span></td>
                                    <td><span className="dim">відсутній</span></td>
                                    <td><span className="dim">опціональний</span></td>
                                    <td><span className="dim">суворий</span></td>
                                </tr>
                                <tr className="rowWhite">
                                    <td><span className="dim">Фідбек</span></td>
                                    <td><span className="dim">відсутній</span></td>
                                    <td><span className="dim">під час заняття</span></td>
                                    <td><span className="dim">завжди</span></td>
                                </tr>
                                <tr className="rowWhite">
                                    <td><span className="dim">Відстеження прогресу</span></td>
                                    <td><span className="dim">відсутнє</span></td>
                                    <td><span className="dim">відсутнє</span></td>
                                    <td><span className="dim">безкоштовно</span></td>
                                </tr>
                                <tr className="rowWhite">
                                    <td><span className="dim">Кількість завдань</span></td>
                                    <td><span className="dim">фіксована</span></td>
                                    <td><span className="dim">обмежена в рамках заняття</span></td>
                                    <td><span className="dim">необмежена</span></td>
                                </tr>
                                </tbody>
                            </table>
                        </div>

                        {/* existing content */}
                        <p className="stepTitle" style={{margin: "16px 0 0 0"}}>
                            Умови коротко
                        </p>
                        <ul className="miniList" style={{marginTop: 10}}>
                            <li>Інтенсивний марафон: 500 грн / 7 днів.</li>
                            <li>Пропуск дня закриває марафон - навчання безкомпромісне але дієве; можна стартувати з
                                наступного циклу.
                            </li>
                        </ul>

                        <p className="miniList" style={{padding: 0}}>
                            * Безкоштовна оцінка рівня і коротка щоденна практика в кілька речень.
                        </p>

                        <div style={{marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap"}}>
                        <Button className="primaryBtn" onClick={startFreeDay1} disabled={ctaLoading}>
                            {"Assess my level and start"}
                        </Button>
                            <Button className="secondaryBtn" onClick={() => setTouOpen(true)}>
                                Terms of use
                            </Button>
                        </div>
                    </div>
                </div>
            </section>

            {/* SOCIAL PROOF */}
            <section className="section" id="proof">
                <div className="sectionInner">
                    <h2 className="sectionTitle">Що кажуть учасники</h2>

                    <div className="testimonialsGrid">
                        <div className="quoteCard">
                            <p className="quote">“Було важко, але я реально стала краще розмовляти!”</p>
                            <p className="quoteAuthor">— Оля</p>
                        </div>

                        <div className="quoteCard">
                            <p className="quote">“Як на мене, переклад — це найдієвіше. Ще супер, що показує аналітику і можеш працювати з помилками”</p>
                            <p className="quoteAuthor">— Андрій</p>
                        </div>

                        <div className="quoteCard">
                            <p className="quote">“Я задоволена! Хоч іноді було дійсно складно, я почуваюся значно впевненіше в деяких заплутаних правилах, типу second/third conditional”</p>
                            <p className="quoteAuthor">— Марина</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* FOOTER */}
            <footer className="footer">
                <div className="footerInner">
                    <div className="footerLeft">
                        © 2026 GoodLang •{" "}
                        <a className="plainLink" href="mailto:goodlang.app@gmail.com">
                            goodlang.app@gmail.com
                        </a>
                    </div>

                    <div className="footerLink" onClick={() => setTouOpen(true)}>
                        Terms of Use and Privacy Policy
                    </div>
                </div>
            </footer>

            {touOpen && <TermsOfUseModal readOnly theme={theme} onClose={() => setTouOpen(false)} />}
        </>
    );
}

/**
 * ✅ ACTION_TYPES you should add (or map to existing ones):
 *
 * BUTTON_CLICK_MARATHON_START_FREE_DAY1
 * BUTTON_CLICK_MARATHON_PROMO_REQUEST
 */
