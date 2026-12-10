import Link from "next/link";
import type { Resource } from "@/lib/resources";
import type { Option } from "@/lib/crud";
import { tr, type Lang } from "@/lib/i18n-core";
import { ImageField } from "./ImageField";

type Props = {
  res: Resource;
  lang: Lang;
  action: (fd: FormData) => Promise<void>;
  values?: Record<string, unknown>;
  refs: Record<string, Option[]>;
  selfId?: number;
  labels: { save: string; cancel: string; none: string };
};

const DEFAULTS: Record<string, unknown> = { active: true, unit: "pcs" };

export function ResourceForm({ res, lang, action, values, refs, selfId, labels }: Props) {
  const v = (name: string) => (values ? values[name] : DEFAULTS[name]);

  return (
    <form action={action} className="card grid grid-cols-1 gap-4 md:grid-cols-2">
      {res.fields.map((f) => {
        const label = tr(f.label, lang) + (f.required ? " *" : "");
        const id = `f-${f.name}`;
        const val = v(f.name);

        if (f.type === "checkbox") {
          return (
            <label key={f.name} className="flex items-center gap-2 text-sm md:col-span-2">
              <input type="checkbox" name={f.name} defaultChecked={Boolean(val)} className="h-4 w-4" />
              {label}
            </label>
          );
        }
        if (f.type === "textarea") {
          return (
            <div key={f.name} className="md:col-span-2">
              <label className="label" htmlFor={id}>{label}</label>
              <textarea id={id} name={f.name} rows={3} defaultValue={(val as string) ?? ""} className="input" />
            </div>
          );
        }
        if (f.type === "image") {
          return (
            <div key={f.name} className="md:col-span-2">
              <label className="label">{label}</label>
              <ImageField name={f.name} initial={(val as string) ?? ""} folder="logos" lang={lang} />
            </div>
          );
        }
        if (f.type === "enum") {
          return (
            <div key={f.name}>
              <label className="label" htmlFor={id}>{label}</label>
              <select id={id} name={f.name} defaultValue={(val as string) ?? ""} required={f.required} className="input">
                <option value="">{labels.none}</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>{tr(o.label, lang)}</option>
                ))}
              </select>
            </div>
          );
        }
        if (f.type === "select") {
          const opts = (refs[f.name] ?? []).filter((o) => f.ref !== res.key || o.id !== selfId);
          return (
            <div key={f.name}>
              <label className="label" htmlFor={id}>{label}</label>
              <select id={id} name={f.name} defaultValue={val ? String(val) : ""} required={f.required} className="input">
                <option value="">{labels.none}</option>
                {opts.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </div>
          );
        }
        return (
          <div key={f.name}>
            <label className="label" htmlFor={id}>{label}</label>
            <input
              id={id}
              name={f.name}
              type={f.type === "email" ? "email" : f.type === "int" ? "number" : "text"}
              inputMode={f.type === "money" ? "decimal" : undefined}
              step={f.type === "int" ? 1 : undefined}
              maxLength={f.maxLength}
              required={f.required}
              defaultValue={val == null ? "" : String(val)}
              className={`input ${f.type === "money" ? "text-right tabular-nums" : ""}`}
            />
          </div>
        );
      })}
      <div className="flex gap-2 md:col-span-2">
        <button className="btn-primary">{labels.save}</button>
        <Link href={`/m/${res.key}`} className="btn-outline">{labels.cancel}</Link>
      </div>
    </form>
  );
}
