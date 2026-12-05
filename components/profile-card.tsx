"use client";

import { CircleAlert, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FieldEditor } from "@/components/field-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { useDictionary } from "@/components/use-dictionary";
import { addMember, editField, editMember, removeMember } from "@/lib/conversation";
import { CORE_FIELDS } from "@/lib/config/questions";
import { MEMBER_FIELDS, PROFILE_FIELDS, type ProfileFieldName } from "@/lib/domain/fields";
import { RELATIONS, type Relation } from "@/lib/domain/options";
import { formatValue } from "@/lib/i18n/describe";
import { fmt } from "@/lib/i18n/dictionary";
import { completeness } from "@/lib/questions/plan";
import type { FamilyMember } from "@/lib/schemas/profile";
import { useApp } from "@/lib/store";

/** Shown even while unknown, because most schemes depend on them. */
const ALWAYS_SHOWN: readonly ProfileFieldName[] = [...CORE_FIELDS, "casteCategory", "ruralUrban"];
const UNSURE_BELOW = 0.5;

type Value = string | number | boolean;

interface RowProps {
  field: ProfileFieldName;
  value: Value | null;
  heard?: string | null;
  note?: string | null;
  unsure?: boolean;
  conflict?: boolean;
  onSave: (value: Value | null) => void;
}

function FieldRow({ field, value, heard, note, unsure, conflict, onSave }: RowProps) {
  const { dict } = useDictionary();
  const [editing, setEditing] = useState(false);
  const label = dict.fields[field];

  if (editing) {
    return (
      <li className="flex flex-col gap-2 border-b py-3 last:border-b-0">
        <p className="font-semibold">{label}</p>
        <FieldEditor field={field} value={value} onSave={onSave} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="border-b py-1 last:border-b-0">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex min-h-12 w-full items-center gap-3 rounded-md py-2 text-left xl:min-h-10 xl:py-1 hover:bg-accent disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted-foreground">{label}</span>
          <span className={value === null ? "text-muted-foreground" : "font-semibold"}>
            {value === null ? dict.profile.unknown : formatValue(dict, field, value)}
          </span>
          {heard && (
            <span className="block text-sm break-words text-muted-foreground">{fmt(dict.profile.heard, { text: heard })}</span>
          )}
          {note && <span className="block text-sm text-possible-foreground">{note}</span>}
          {conflict && <span className="block text-sm text-possible-foreground">{dict.profile.conflict}</span>}
        </span>
        {(conflict || unsure) && <Badge variant="possible"><CircleAlert aria-hidden />{dict.profile.unsure}</Badge>}
        <span className="sr-only">{fmt(dict.profile.edit, { field: label })}</span>
        {value === null ? (
          <Plus aria-hidden className="size-5 shrink-0 text-primary" />
        ) : (
          <Pencil aria-hidden className="size-5 shrink-0 text-primary" />
        )}
      </button>
    </li>
  );
}

function ExpandButton({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const { dict } = useDictionary();
  return (
    <Button variant="ghost" size="sm" className="-ml-4" aria-expanded={expanded} onClick={onToggle}>
      {expanded ? dict.profile.showLess : dict.profile.showAll}
    </Button>
  );
}

function MemberCard({ member }: { member: FamilyMember }) {
  const { dict } = useDictionary();
  const contradictions = useApp((s) => s.profile.contradictions);
  const [expanded, setExpanded] = useState(false);
  const relation = dict.relation[member.relation];
  // Gender usually follows from the relation, so it is only listed with the full set.
  const known = MEMBER_FIELDS.filter((f) => f === "age" || (f !== "gender" && member[f] !== null));

  return (
    <Card className="px-4 py-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-lg font-bold">{relation}</h4>
        <Button variant="ghost" size="icon" aria-label={`${dict.profile.remove}: ${relation}`} onClick={() => removeMember(member.id)}>
          <Trash2 aria-hidden />
        </Button>
      </div>
      <ul>
        {(expanded ? MEMBER_FIELDS : known).map((field) => (
          <FieldRow
            key={field}
            field={field}
            value={member[field]}
            unsure={member[field] !== null && member.confidence < UNSURE_BELOW}
            conflict={contradictions.some((c) => c.subjectId === member.id && c.field === field)}
            onSave={(value) => editMember(member.id, { [field]: value })}
          />
        ))}
      </ul>
      <ExpandButton expanded={expanded} onToggle={() => setExpanded(!expanded)} />
    </Card>
  );
}

function Completeness() {
  const { dict } = useDictionary();
  const profile = useApp((s) => s.profile);
  const { known, total } = completeness(profile);
  const text = fmt(dict.profile.meter, { known, total });
  return (
    <div>
      <p className="text-sm font-semibold">{text}</p>
      <div
        role="meter"
        aria-label={dict.profile.meterLabel}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={known}
        aria-valuetext={text}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-border"
      >
        <div className="h-full rounded-full bg-strong-foreground transition-[width]" style={{ width: `${(known / total) * 100}%` }} />
      </div>
    </div>
  );
}

/** `titled` is off inside the drawer, which has its own title. */
export function ProfileCard({ titled = true }: { titled?: boolean }) {
  const { dict } = useDictionary();
  const profile = useApp((s) => s.profile);
  // An edit must not compete with a reply that is being prepared.
  const busy = useApp((s) => s.activity === "processing");
  const [expanded, setExpanded] = useState(false);

  const conflicted = (field: string) => profile.contradictions.some((c) => c.subjectId === "self" && c.field === field);
  const known = PROFILE_FIELDS.filter((f) => profile[f] !== null || conflicted(f));
  const isEmpty = known.length === 0 && profile.familyMembers.length === 0;
  const shown = expanded ? PROFILE_FIELDS : PROFILE_FIELDS.filter((f) => known.includes(f) || ALWAYS_SHOWN.includes(f));
  const land = profile.landHoldingAcres;
  const landNote = land?.note
    ? fmt(land.value === null ? dict.profile.landNeedsState : dict.profile.landNote, { note: land.note })
    : null;

  return (
    <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
      <div>
        {titled && <h2 className="text-xl">{dict.profile.title}</h2>}
        <p className="text-sm text-muted-foreground">{isEmpty ? dict.profile.empty : dict.profile.intro}</p>
      </div>
      <Completeness />
      <Card className="px-4 py-2">
        <ul>
          {shown.map((field) => (
            <FieldRow
              key={field}
              field={field}
              value={profile[field]?.value ?? null}
              heard={profile[field]?.sourceText}
              note={field === "landHoldingAcres" ? landNote : null}
              unsure={(profile[field]?.confidence ?? 1) < UNSURE_BELOW}
              conflict={conflicted(field)}
              onSave={(value) => editField(field, value)}
            />
          ))}
        </ul>
        <ExpandButton expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      </Card>

      <h3 className="text-lg">{dict.profile.family}</h3>
      {profile.familyMembers.map((member) => <MemberCard key={member.id} member={member} />)}
      <NativeSelect
        aria-label={dict.profile.addMember}
        value=""
        disabled={profile.familyMembers.length >= 20}
        onChange={(event) => event.target.value && addMember(event.target.value as Relation)}
      >
        <option value="">{dict.profile.addMember}</option>
        {RELATIONS.map((relation) => <option key={relation} value={relation}>{dict.relation[relation]}</option>)}
      </NativeSelect>
    </fieldset>
  );
}
