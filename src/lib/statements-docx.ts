// Recruiter pay statements as a Word file: one page per recruiter, with the
// same numbers as their row in the payroll sheet.
import { BASE_PATH } from "@/lib/basePath";
import { downloadDocx, type DocBlock, type DocCell, type DocImage } from "@/lib/docx";
import { MINUTES_PER_DAY, amount, paidText, pay, type Statement } from "@/lib/statements";
import type { RecruiterTeam } from "@/lib/carriers/types";

export interface StatementDoc {
  s: Statement;
  no: string; // statement number
}

const GRAY = "555555";
const SHEET_GREEN = "38761D";

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

function statementBlocks({ s, no }: StatementDoc, ym: string, date: string, team: RecruiterTeam, logo: boolean): DocBlock[] {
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
    widths: [2.6, 1.1, 3.3],
    rows: [
      [
        { text: `Statement ${no}`, bold: true, size: 12 },
        { text: fmtDate(date), size: 12, align: "center" },
        { text: s.row.name, bold: true, size: 12, align: "right" },
      ],
    ],
  });
  blocks.push({ kind: "spacer", size: 10 });

  // the recruiter's row from the payroll sheet, with the sheet's columns
  const uz = team === "uzbek";
  const r = s.row;
  const num = (v: number) => amount(v);
  const cols: [string, number, string][] = [
    ["Names", 1.55, r.name],
    ["Work days", 0.5, String(s.workDays)],
    ...(uz ? [["e.r", 0.6, String(s.rate)] as [string, number, string]] : []),
    ["Minutes late", 0.55, String(s.late)],
    ["Unpaid days", 0.55, String(s.unpaid)],
    ["Charges", 0.6, String(-s.charges)],
    ["Base Pay", 0.8, num(s.base)],
    ["Comission", 0.8, num(s.commission)],
    ["Being Paid", 1.05, num(s.paid)],
  ];
  if (!uz) cols[0][1] += 0.6; // no e.r column: give the name the room
  blocks.push({
    kind: "table",
    grid: true,
    widths: cols.map((c) => c[1]),
    rows: [
      cols.map(([h], i): DocCell => ({ text: h, bold: true, size: 8, color: "FFFFFF", fill: SHEET_GREEN, align: i ? "center" : "left" })),
      cols.map(([, , v], i): DocCell => ({ text: v, size: 8.5, bold: i === cols.length - 1, align: i ? "right" : "left" })),
    ],
  });
  blocks.push({ kind: "spacer", size: 6 });
  blocks.push({
    kind: "para",
    size: 9,
    color: GRAY,
    text:
      `Day rate ${pay(s, s.dayRate)} · unpaid days ${pay(s, s.unpaidDed)} · late ${pay(s, s.lateDed)} · ` +
      `total ${pay(s, s.total)}${uz && !s.inLocal ? ` × ${s.rate.toLocaleString("en-US")}` : ""} = ${paidText(s, team)}`,
  });

  blocks.push({ kind: "spacer", size: 24 });
  blocks.push({
    kind: "para",
    size: 8,
    color: GRAY,
    text:
      `Being Paid = base pay − unpaid days × day rate − minutes late × day rate ÷ ${MINUTES_PER_DAY} + commission − charges` +
      `${uz && !s.inLocal ? ", times the exchange rate" : ""}. Day rate = base pay ÷ work days. ` +
      `${uz ? "Paid in UZS." : "Paid in USD."} Questions about this statement? Contact payroll.`,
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
export async function downloadStatementsDocx(filename: string, docs: StatementDoc[], ym: string, date: string, team: RecruiterTeam) {
  const logo = await loadLogo();
  const blocks = docs.flatMap((d, i) => [...(i ? [{ kind: "pageBreak" } as DocBlock] : []), ...statementBlocks(d, ym, date, team, !!logo)]);
  downloadDocx(filename, blocks, logo ? [logo] : []);
}
