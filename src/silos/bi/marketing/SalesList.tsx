import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/api";

const crm = "/api/v1/bi/crm/contacts";
const button = "rounded border border-white/20 p-2 disabled:opacity-50";
type Match = { id: string; full_name: string; company_name: string | null };
export function parseProspects(input: string) {
  const lines = input.trim().split(/\r?\n/);
  const seen = new Set<string>();
  if (lines.length > 100) throw Error("Review at most 100 people per list.");
  return lines.map((line) => {
    const [name, company, title, url, extra] = line.split("\t").map((v) => v.trim());
    if (
      !name ||
      !company ||
      !url ||
      extra !== undefined ||
      !/^https:\/\/(www\.)?linkedin\.com\/sales\/(lead|people)\/[\w,%-]+\/?$/i.test(url)
    )
      throw Error("Check each row and remove query strings from links.");
    const key = url.split("/")[5]!.split(",")[0]!.toLowerCase();
    if (!key || seen.has(key)) throw Error("Remove duplicate or incomplete lead links before review.");
    seen.add(key);
    return { name, company, title, url };
  });
}
function Review({
  person,
  advance,
}: {
  person: ReturnType<typeof parseProspects>[number];
  advance: (saved: boolean) => void;
}) {
  const matches = useQuery({
    queryKey: ["bi", "salesNavigator", person.url],
    gcTime: 0,
    retry: false,
    queryFn: () => api.get<Match[]>(crm + "?q=" + encodeURIComponent(person.name) + "&page=1&pageSize=25"),
  });
  const save = useMutation({
    retry: false,
    mutationFn: async (id?: string) => {
      if (id) {
        const r = await api.post<{ tagged: number }>(crm + "/bulk-tag", { ids: [id], tag: "sales_navigator" });
        if (r.tagged !== 1) throw Error();
      } else {
        const r = await api.post<{ id: string }>(crm, {
          full_name: person.name,
          title: person.title,
          notes: person.company + " · " + person.url,
          tags: ["sales_navigator"],
        });
        if (!r.id) throw Error();
      }
    },
    onSuccess: () => advance(true),
    onError: () => {
      void matches.refetch();
    },
  });
  return (
    <article className="space-y-2 break-words border border-white/20 rounded p-3">
      <a className="underline" href={person.url} target="_blank" rel="noreferrer">
        {person.name} · {person.company} · {person.title}
      </a>
      {matches.isPending && <p>Checking CRM…</p>}
      {matches.isError && <p role="alert">CRM unavailable. Intake blocked.</p>}
      {matches.data?.map((m) => (
        <div key={m.id}>
          <a href={"/silo/bi/crm/contacts/" + m.id} target="_blank" rel="noreferrer" className="underline">
            {m.full_name} · {m.company_name}
          </a>{" "}
          <button className={button} disabled={save.isPending} onClick={() => save.mutate(m.id)}>
            Tag verified match
          </button>
        </div>
      ))}
      {matches.data?.length === 0 && (
        <button
          className={button}
          disabled={save.isPending || matches.isFetching}
          onClick={() => save.mutate(undefined)}
        >
          Confirmed new · create without email
        </button>
      )}
      <button className={button} disabled={save.isPending} onClick={() => advance(false)}>
        Skip
      </button>
      {save.isError && <p role="alert">Save unconfirmed. Check CRM before retry.</p>}
    </article>
  );
}
export default function SalesList() {
  const [input, setInput] = useState(""),
    [error, setError] = useState("");
  const [list, setList] = useState<ReturnType<typeof parseProspects>>([]);
  const [index, setIndex] = useState(0),
    [saved, setSaved] = useState(0);
  const current = list[index];
  return (
    <section className="space-y-3">
      <h3>Review permitted Sales Navigator prospects</h3>
      <p>
        Use only records you have permission to enter. No scraping or bulk export. Verify identity and company before
        tagging. New records need firm matching in CRM. Intake grants no consent, enrollment or registration.
      </p>
      {!current && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              setList(parseProspects(input));
              setIndex(0);
              setSaved(0);
              setError("");
              setInput("");
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <label>
            One person per line, separated by tabs. Enter name, company, title and Sales Navigator lead URL.
            <textarea
              className="w-full bg-black/30 p-3"
              rows={5}
              required
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <button className={button}>Review permitted list</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {list.length > 0 && (
        <p role="status">
          {index} of {list.length} reviewed · {saved} saved or tagged · {index - saved} skipped
        </p>
      )}
      {current && (
        <Review
          key={current.url}
          person={current}
          advance={(ok) => {
            if (ok) setSaved(saved + 1);
            setIndex(index + 1);
          }}
        />
      )}
    </section>
  );
}
