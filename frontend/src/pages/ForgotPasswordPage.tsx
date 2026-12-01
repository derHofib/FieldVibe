import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { authApi } from "../api/endpoints";
import { AuthLayout } from "../components/AuthLayout";
import { RechtlicheLinks } from "../components/RechtlicheLinks";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await authApi.passwortVergessen(email);
    } catch {
      /* Immer derselbe Hinweis (Enumeration-Schutz), siehe auth.py */
    } finally {
      setSubmitting(false);
      setDone(true);
    }
  }

  return (
    <AuthLayout fuss={<RechtlicheLinks className="mt-8" />}>
      <div>
        <div>
          <h1 className="mb-1.5 text-titel-mobil font-semibold tracking-[-0.02em] text-label">
            Passwort vergessen
          </h1>
          <p className="mb-6 text-sekundaer text-label2">
            Wir senden dir einen Link zum Zurücksetzen, falls die Adresse bekannt ist.
          </p>

          {done ? (
            <p className="border rounded-[var(--radius-ap-md)] border-st-erledigt px-3 py-2 text-fliess text-st-erledigt">
              Falls ein Konto mit dieser E-Mail existiert, wurde eine Nachricht mit weiteren
              Schritten verschickt.
            </p>
          ) : (
            <form onSubmit={handleSubmit}>
              <label htmlFor="forgot-email" className="mb-1 block text-fliess font-medium text-label">
                E-Mail
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-ap btn-touch mb-4"
              />
              <button
                type="submit"
                disabled={submitting}
                className="btn-touch btn-ap-primary w-full py-2 disabled:opacity-50"
              >
                {submitting ? "Senden…" : "Link anfordern"}
              </button>
            </form>
          )}

          <Link to="/login" className="mt-4 block text-center text-sekundaer text-label2 hover:text-label">
            Zurück zur Anmeldung
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
