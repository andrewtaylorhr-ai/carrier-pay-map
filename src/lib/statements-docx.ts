// Recruiter pay statements as a Word file, laid out like the on-screen
// statement: one page per recruiter.
import { BASE_PATH } from "@/lib/basePath";
import { downloadDocx, type DocBlock, type DocCell, type DocImage } from "@/lib/docx";
import { AFTER_TIERS, HIRE_TIERS, MINUTES_PER_DAY, amount, money, ordinal, type PayLine, type Statement } from "@/lib/statements";

export interface StatementDoc {
  s: Statement;
  no: string; // statement number
}

const GRAY = "555555";
const RED = "B42318";

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};
const neg = (v: number) => (v < 0 ? RED : undefined);

function statementBlocks({ s, no }: StatementDoc, ym: string, date: string, rate: number | null, logo: boolean): DocBlock[] {
  const blocks: DocBlock[] = [];
  blocks.push({
    kind: "table",
    widths: [2.2, 2.8, 2.0],
    rows: [
      [
        logo ? { image: { id: "logo", width: 1.1, height: 1.1 } } : { text: "Class A Recruiting", bold: true, size: 14 },
        { text: "Recruiter Pay Statement", bold: true, size: 16, align: "center" },
        { text: `Period ${fmtDate(`${ym}-01`)} – ${fmtDate(monthEnd(ym))}`, bold: true, size: 9, align: "right" },
      ],
    ],
  });
  blocks.push({ kind: "spacer", size: 14 });
  blocks.push({
    kind: "table",
    widths: [2.6, 1.8, 2.6],
    rows: [
      [
        { text: `Statement ${no}`, bold: true, size: 12 },
        { text: fmtDate(date), size: 12, align: "center" },
        { text: `Recruiter ${s.recruiter}`, bold: true, size: 12, align: "right" },
      ],
    ],
  });
  blocks.push({ kind: "spacer", size: 6 });

  const left: [string, string, string?][] = [
    ["Base pay (Fix)", money(s.fix)],
    [`Unpaid days (${s.unpaid})`, money(s.unpaidDed), neg(s.unpaidDed)],
    [`Late (${s.late} min)`, money(s.lateDed), neg(s.lateDed)],
    ["Commission (hire pay)", money(s.hirePay)],
    ["Charges", money(s.charges), neg(s.charges)],
    ["Total (USD)", money(s.total)],
  ];
  const right: [string, string][] = [
    ["Work days", String(s.workDays)],
    ["Unpaid days", String(s.unpaid)],
    ["Minutes late", String(s.late)],
    ["Day rate", money(s.dayRate)],
    rate != null ? ["Exchange rate", `${rate.toLocaleString("en-US")} UZS`] : ["", ""],
    ["Being Paid", rate != null ? `${amount(s.paid)} UZS` : money(s.total)],
  ];
  blocks.push({
    kind: "table",
    widths: [0.4, 1.9, 1.2, 0.5, 1.7, 1.3],
    rows: left.map((l, i) => {
      const tot = i === left.length - 1;
      return [
        {},
        { text: l[0], bold: true, size: 9, top: tot },
        { text: l[1], bold: tot, size: 9, align: "right", color: l[2], top: tot },
        {},
        { text: right[i][0], bold: true, size: 9, top: tot },
        { text: right[i][1], bold: tot, size: 9, align: "right", top: tot },
      ] as DocCell[];
    }),
  });

  const drivers = s.lines.filter((l) => l.hire);
  const commission = s.lines.filter((l) => !l.hire);
  blocks.push({ kind: "para", text: drivers.length ? "Hire Pay by Driver" : "Commission", bold: true, size: 14, spaceAfter: 40 });

  const lineTable = (ls: PayLine[]): DocBlock => ({
    kind: "table",
    widths: [0.4, 1.2, 2.9, 1.1, 1.4],
    rows: [
      [{}, { text: "Payment Type", bold: true, size: 9 }, { text: "Description", bold: true, size: 9 }, { text: "Payment", bold: true, size: 9, align: "right" }, { text: "Note", bold: true, size: 9 }],
      ...ls.map((l): DocCell[] => [{}, { text: l.type, size: 9 }, { text: l.desc, size: 9 }, { text: money(l.amount), size: 9, align: "right" }, { text: l.note, size: 9 }]),
      [{}, {}, {}, { text: money(ls.reduce((t, l) => t + l.amount, 0)), bold: true, size: 9, align: "right", top: true }, {}],
    ],
  });

  const groups: PayLine[][] = [];
  for (const l of drivers) {
    const last = groups[groups.length - 1];
    if (last && last[0].hire!.key === l.hire!.key) last.push(l);
    else groups.push([l]);
  }
  for (const g of groups) {
    const h = g[0].hire!;
    blocks.push({
      kind: "table",
      widths: [0.4, 4.9, 1.7],
      rows: [
        [
          {},
          { text: `${h.driver}${h.company ? ` — ${h.company}` : ""}${h.account ? `, ${h.account}` : ""}`, underline: true, size: 9 },
          { text: `Hired ${fmtDate(`${ym}-${String(h.day).padStart(2, "0")}`)}`, underline: true, size: 9, align: "right" },
        ],
      ],
    });
    blocks.push(lineTable(g));
  }
  if (commission.length) blocks.push(lineTable(commission));
  if (!s.lines.length) blocks.push({ kind: "para", text: "No drivers on this statement.", italic: true, color: GRAY, size: 9, indent: true });

  blocks.push({
    kind: "table",
    widths: [0.4, 2.8, 1.2, 1.2, 1.4],
    rows: [
      [
        {},
        { text: "", top: true },
        { text: money(s.hirePay), bold: true, size: 11, align: "right", top: true },
        { text: `Drivers ${drivers.filter((l) => l.type !== "BONUS").length}`, bold: true, size: 11, align: "right", top: true },
        { text: `New hires ${s.hires}`, bold: true, size: 11, align: "right", top: true },
      ],
    ],
  });
  blocks.push({ kind: "spacer", size: 14 });
  blocks.push({
    kind: "para",
    size: 8,
    color: GRAY,
    text:
      `Monthly pay = base pay (Fix) + hire pay. Hire pay adds up by hire number in the month: ` +
      `${HIRE_TIERS.map((r, i) => `${ordinal(i + 1)} ${money(r)}`).join(" · ")} · each hire after that ${money(AFTER_TIERS)}. ` +
      `PAM drivers are paid a flat $200.00 each and do not count as hires. Unpaid days are deducted at the day rate (Fix ÷ work days); ` +
      `late minutes at the day rate ÷ ${MINUTES_PER_DAY}. ${rate != null ? "Paid in UZS at the exchange rate shown." : "Paid in USD."} ` +
      `Questions about this statement? Contact payroll.`,
  });
  return blocks;
}

async function loadLogo(): Promise<DocImage | null> {
  try {
    const res = await fetch(`${BASE_PATH}/logos/class-a.png`);
    if (!res.ok) return null;
    return { id: "logo", data: new Uint8Array(await res.arrayBuffer()) };
  } catch {
    return null;
  }
}

// One Word file with a page per statement.
export async function downloadStatementsDocx(filename: string, docs: StatementDoc[], ym: string, date: string, rate: number | null) {
  const logo = await loadLogo();
  const blocks = docs.flatMap((d, i) => [...(i ? [{ kind: "pageBreak" } as DocBlock] : []), ...statementBlocks(d, ym, date, rate, !!logo)]);
  downloadDocx(filename, blocks, logo ? [logo] : []);
}
