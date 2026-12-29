import { type NotificationSettings, SIGNAL_GROUPS, type SignalGroup } from "@mtm/core";
import { Field } from "./Form.tsx";
import { type PushState, useNotifications } from "./notifications.ts";
import { saveNotifications, type Snapshot } from "./store.ts";

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const TEXTS: Record<PushState, string> = {
  inconnu: "",
  impossible: "Ce navigateur ne sait pas recevoir de notifications. Sur ton téléphone, ouvre MTM dans Chrome et installe-le.",
  refusé: "Tu as bloqué les notifications de MTM. Pour les autoriser, ouvre les réglages du site dans ton navigateur, puis Notifications, et recharge cette page.",
  éteint: "MTM peut te prévenir quand un geste est utile, sans que tu ouvres l’application. Une notification par jour au plus.",
  allumé: "Cet appareil reçoit les notifications de MTM : une par jour au plus, sauf si une banque ne peut plus être lue.",
};

export function Settings({ store }: { store: Snapshot }) {
  const { state, error, busy, enable, disable } = useNotifications();
  const settings = store.notifications;
  const save = (change: Partial<NotificationSettings>) => void saveNotifications({ ...settings, ...change });
  const hour = (name: "from" | "to", label: string) => (
    <Field label={label}>
      <select value={settings[name]} onChange={(e) => save({ [name]: e.target.value })}>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {Number(h.slice(0, 2))} h
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className="settings">
      <section>
        <h2>Sur cet appareil</h2>
        <p>{TEXTS[state]}</p>
        {error && <p role="alert">{error}</p>}
        {(state === "éteint" || state === "allumé") && (
          <div className="actions">
            <button type="button" className={state === "allumé" ? "quiet" : undefined} disabled={busy} onClick={state === "allumé" ? disable : enable}>
              {state === "allumé" ? "Désactiver les notifications" : "Activer les notifications"}
            </button>
          </div>
        )}
      </section>
      <section>
        <h2>Ce que tu veux recevoir</h2>
        <p className="hint">Ce que tu coupes ici reste visible dans ton carnet de route. Ces choix valent pour tous tes appareils.</p>
        {(Object.keys(SIGNAL_GROUPS) as SignalGroup[]).map((g) => (
          <label key={g} className="check">
            <input
              type="checkbox"
              checked={!settings.muted.includes(g)}
              onChange={(e) => save({ muted: e.target.checked ? settings.muted.filter((m) => m !== g) : [...settings.muted, g] })}
            />
            <span>
              {SIGNAL_GROUPS[g].name}
              <small>{SIGNAL_GROUPS[g].hint}</small>
            </span>
          </label>
        ))}
      </section>
      <section>
        <h2>Heures calmes</h2>
        <p className="hint">Rien ne sonne pendant ces heures, même en cas d’urgence. Heure de Paris.</p>
        <div className="hours">
          {hour("from", "De")}
          {hour("to", "À")}
        </div>
      </section>
      <section>
        <h2>Écran verrouillé</h2>
        <label className="check">
          <input type="checkbox" checked={settings.amounts} onChange={(e) => save({ amounts: e.target.checked })} />
          <span>
            Afficher les montants dans les notifications<small>Éteint, personne ne lit tes chiffres par-dessus ton épaule</small>
          </span>
        </label>
      </section>
    </div>
  );
}
