import { AnimatePresence, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import type { CSSProperties } from "react";
import type { ScreenView } from "../../lib/types";
import { lobbyTitleScale } from "../lobbyTitle";
import { variants } from "../motion";

/*
 * Two columns: the big quiz title, the captions and the teams on the left, the QR almost the screen's height on the
 * right. The QR is drawn straight from qrcode.react: its size comes from CSS (vh), so it follows the window when the
 * screen goes fullscreen after the lobby is up; the shared <Qr> takes a fixed size in pixels.
 */
export default function LobbyView({ view }: { view: ScreenView }) {
  const titleStyle = { "--k": lobbyTitleScale(view.quiz_title) } as CSSProperties;
  return (
    <div className={`scr-lobby${view.qr_visible ? "" : " scr-lobby-noqr"}`}>
      <div className="scr-lobby-info">
        <div className="scr-lobby-title" style={titleStyle}>
          {view.quiz_title}
        </div>
        <div className="scr-lobby-rule" />
        {view.qr_visible && (
          <div className="scr-lobby-cap">
            <div className="scr-lobby-scan">Сканируйте, чтобы войти</div>
            <div className="scr-lobby-addr">{view.join_url.replace(/^https?:\/\//, "")}</div>
          </div>
        )}
        <ul className="scr-lobby-teams">
          {/* initial={false}: teams already there at the first draw do not pop */}
          <AnimatePresence initial={false}>
            {view.teams.map((t) => (
              <motion.li key={t.id} className="scr-lobby-team" variants={variants.pop} initial="hidden" animate="visible" exit="exit">
                <span className="scr-lobby-ok">✓</span>
                <span className="scr-lobby-name">{t.name}</span>
              </motion.li>
            ))}
            {view.teams.length === 0 && (
              <motion.li key="waiting" className="scr-lobby-wait" variants={variants.fade} initial="hidden" animate="visible" exit="exit">
                Ждём команды
                <span className="scr-lobby-dots">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              </motion.li>
            )}
          </AnimatePresence>
        </ul>
      </div>
      {view.qr_visible && (
        <div className="qr scr-lobby-qr">
          <QRCodeSVG value={view.join_url} size={512} marginSize={0} />
        </div>
      )}
    </div>
  );
}
