"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { V2 } from "@/components/v2/tokens";
import { EBtn, IconV2 } from "@/components/v2";
import {
  INITIAL_DATA,
  type ProfileData,
} from "@/components/profile/profile-wizard";
import {
  HairColorPicker,
  SkinColorPicker,
} from "@/components/profile/appearance-pickers";
import { INTEREST_OPTIONS } from "@/lib/constants/interests";

/**
 * Nieuw kindprofiel in één scherm: alleen wat nodig is voor een goed
 * eerste verhaal (naam, leeftijd, geslacht, huid- en haarkleur, een paar
 * interesses). Knuffel, vriendjes, huisdieren, angsten en de rest van het
 * uiterlijk vult de ouder later aan op de profielpagina. Na opslaan gaat
 * de ouder direct naar de verhaalwizard.
 */

const fieldLabel = {
  fontFamily: V2.ui,
  fontSize: 11,
  fontWeight: 500,
  letterSpacing: "0.1em",
  textTransform: "uppercase" as const,
  color: V2.inkMute,
  display: "block",
  marginBottom: 8,
};

const underlineInput = {
  width: "100%",
  padding: "10px 0",
  border: "none",
  borderBottom: `1px solid ${V2.paperShade}`,
  background: "transparent",
  fontSize: 16,
  fontFamily: V2.body,
  color: V2.ink,
  outline: "none",
};

const GENDERS = [
  { value: "boy", label: "Jongen" },
  { value: "girl", label: "Meisje" },
  { value: "other", label: "Anders" },
];

function ageFrom(dateOfBirth: string): number | null {
  if (!dateOfBirth) return null;
  const today = new Date();
  const birth = new Date(dateOfBirth);
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

/** Nederlandse bezitsvorm: Emma's, Daans, Lars'. */
function possessive(name: string): string {
  if (/[sxz]$/i.test(name)) return `${name}'`;
  if (/[aeiouy]$/i.test(name)) return `${name}'s`;
  return `${name}s`;
}

export function QuickProfileForm() {
  const router = useRouter();
  const [data, setData] = useState<ProfileData>(INITIAL_DATA);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = (u: Partial<ProfileData>) => setData((d) => ({ ...d, ...u }));
  const age = ageFrom(data.dateOfBirth);
  const validAge = age !== null && age >= 0 && age <= 10;
  const canSubmit = Boolean(data.name.trim() && validAge && data.gender);
  const childName = data.name.trim() || "je kind";

  const today = new Date();
  const maxDate = today.toISOString().split("T")[0];
  const minDate = new Date(today.getFullYear() - 10, today.getMonth(), today.getDate())
    .toISOString()
    .split("T")[0];

  function toggleInterest(value: string) {
    update({
      interests: data.interests.includes(value)
        ? data.interests.filter((i) => i !== value)
        : [...data.interests, value],
    });
  }

  async function submit() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/children", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, name: data.name.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.error || "Er ging iets mis. Probeer het opnieuw.");
        setSaving(false);
        return;
      }
      const child = (await res.json()) as { id?: string };
      router.push(child.id ? `/generate/${child.id}` : "/dashboard");
    } catch {
      setError("Er ging iets mis. Probeer het opnieuw.");
      setSaving(false);
    }
  }

  return (
    <div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 24,
          marginBottom: 28,
        }}
      >
        <div>
          <label style={fieldLabel} htmlFor="qp-name">Naam</label>
          <input
            id="qp-name"
            type="text"
            value={data.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="Bijv. Emma"
            maxLength={60}
            style={underlineInput}
          />
        </div>
        <div>
          <label style={fieldLabel} htmlFor="qp-dob">Geboortedatum</label>
          <input
            id="qp-dob"
            type="date"
            value={data.dateOfBirth}
            min={minDate}
            max={maxDate}
            onChange={(e) => update({ dateOfBirth: e.target.value })}
            style={underlineInput}
          />
          {data.dateOfBirth && age !== null && !validAge && (
            <p
              style={{
                fontFamily: V2.body,
                fontStyle: "italic",
                fontSize: 13,
                color: V2.heart,
                marginTop: 8,
              }}
            >
              Ons Verhaaltje is bedoeld voor kinderen van 0 tot 10 jaar.
            </p>
          )}
        </div>
      </div>

      <div style={{ marginBottom: 32 }}>
        <label style={fieldLabel}>Geslacht</label>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {GENDERS.map((g) => {
            const active = data.gender === g.value;
            return (
              <button
                key={g.value}
                type="button"
                onClick={() => update({ gender: g.value })}
                aria-pressed={active}
                style={{
                  padding: "14px 10px",
                  background: active ? V2.ink : "transparent",
                  color: active ? V2.paper : V2.ink,
                  border: `1px solid ${active ? V2.ink : V2.paperShade}`,
                  cursor: "pointer",
                  fontFamily: V2.display,
                  fontSize: 17,
                  fontStyle: active ? "italic" : "normal",
                }}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 20, marginBottom: 32 }}>
        <SkinColorPicker value={data.skinColor} onChange={(v) => update({ skinColor: v })} />
        <HairColorPicker value={data.hairColor} onChange={(v) => update({ hairColor: v })} />
      </div>

      <div style={{ marginBottom: 28 }}>
        <label style={fieldLabel}>
          Waar houdt {childName} van?{" "}
          <span style={{ textTransform: "none", letterSpacing: 0, fontStyle: "italic" }}>
            (kies er gerust een paar)
          </span>
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {INTEREST_OPTIONS.map((o) => {
            const active = data.interests.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => toggleInterest(o.value)}
                aria-pressed={active}
                style={{
                  padding: "8px 14px",
                  borderRadius: 999,
                  background: active ? V2.ink : "transparent",
                  color: active ? V2.paper : V2.ink,
                  border: `1px solid ${active ? V2.ink : V2.paperShade}`,
                  cursor: "pointer",
                  fontFamily: V2.display,
                  fontSize: 15,
                }}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </div>

      <p
        style={{
          background: V2.paper,
          padding: "14px 16px",
          fontFamily: V2.body,
          fontSize: 14,
          color: V2.inkSoft,
          lineHeight: 1.55,
          margin: "0 0 28px",
        }}
      >
        Haarstijl, oogkleur, knuffel, vriendjes, huisdieren en dingen om te
        vermijden vul je later aan in het profiel. Elk detail maakt de
        volgende verhalen persoonlijker.
      </p>

      {error && (
        <p style={{ fontFamily: V2.ui, fontSize: 14, color: V2.heart, margin: "0 0 16px" }}>
          {error}
        </p>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <EBtn
          kind="primary"
          size="lg"
          onClick={submit}
          style={{
            opacity: canSubmit && !saving ? 1 : 0.4,
            cursor: canSubmit && !saving ? "pointer" : "not-allowed",
          }}
        >
          {saving
            ? "Even geduld…"
            : data.name.trim()
              ? `Maak ${possessive(data.name.trim())} eerste verhaal`
              : "Maak het eerste verhaal"}{" "}
          {!saving && <IconV2 name="arrow" size={16} color={V2.paper} />}
        </EBtn>
      </div>
    </div>
  );
}
