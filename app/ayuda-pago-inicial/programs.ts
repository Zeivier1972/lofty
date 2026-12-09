/**
 * Down-payment help finder: which kinds of help a buyer should ask about.
 *
 * Content rule (same as /primera-casa): no amounts, rates, income limits or
 * deadlines — they change during the year and by county. Each result says what
 * the help is, who it is usually for and what to check, and the lender confirms.
 * The finder only ranks what to ask about; it never says someone qualifies.
 */

export const COUNTIES = ["Miami-Dade", "Broward", "Palm Beach", "Otro lugar de Florida"] as const
export const WORK = [
  "Veterano o militar",
  "Maestro, salud, policía, bomberos o emergencias",
  "Otro trabajo de tiempo completo en Florida",
  "Ninguno de estos",
] as const
export const INCOME = [
  "Menos de $50,000",
  "$50,000 – $80,000",
  "$80,000 – $120,000",
  "$120,000 – $160,000",
  "Más de $160,000",
] as const
export const CREDIT = ["680 o más", "640 – 679", "580 – 639", "Menos de 580", "No lo sé"] as const
export const SAVINGS = ["Menos de $5,000", "$5,000 – $15,000", "$15,000 – $30,000", "Más de $30,000"] as const
export const INCOME_PROOF = ["Con W-2 (empleado)", "Soy independiente (1099 / negocio propio)", "Con ITIN"] as const

export type Answers = {
  firstTime: "Sí" | "No" | ""
  county: (typeof COUNTIES)[number] | ""
  work: (typeof WORK)[number] | ""
  income: (typeof INCOME)[number] | ""
  credit: (typeof CREDIT)[number] | ""
  savings: (typeof SAVINGS)[number] | ""
  proof: (typeof INCOME_PROOF)[number] | ""
}

export type Fit = "alta" | "posible" | "revisar"
export interface Program {
  id: string
  name: string
  fit: Fit
  what: string
  who: string
  check: string
}

export const FIT_LABEL: Record<Fit, string> = {
  alta: "Pregunta por esta primero",
  posible: "Podría aplicarte",
  revisar: "Revisa los requisitos",
}

export function findHelp(a: Answers): Program[] {
  const first = a.firstTime === "Sí"
  const itin = a.proof === "Con ITIN"
  const highIncome = a.income === "Más de $160,000"
  const midHigh = a.income === "$120,000 – $160,000"
  const lowCredit = a.credit === "Menos de 580"
  const fairCredit = a.credit === "580 – 639"
  const vet = a.work === "Veterano o militar"
  const hero = a.work === "Maestro, salud, policía, bomberos o emergencias" || a.work === "Otro trabajo de tiempo completo en Florida"
  const sofla = a.county && a.county !== "Otro lugar de Florida"
  const out: Program[] = []

  // Government programs almost always need a Social Security number and a
  // first-time buyer (no home owned in 3 years), with income and price caps.
  const govOk = !itin
  const govFit = (base: Fit): Fit => {
    if (!govOk) return "revisar"
    if (!first && !vet) return "revisar"
    if (highIncome || lowCredit) return "revisar"
    if (midHigh || fairCredit || a.credit === "No lo sé") return base === "alta" ? "posible" : base
    return base
  }

  if (vet) {
    out.push({
      id: "va",
      name: "Préstamo VA (veteranos y militares)",
      fit: "alta",
      what: "Préstamo garantizado por el gobierno que puede no pedir pago inicial ni seguro hipotecario mensual.",
      who: "Veteranos, militares activos, reservistas y algunos cónyuges sobrevivientes, con su certificado de elegibilidad.",
      check: "Tu certificado de elegibilidad (COE) y el puntaje que pida el prestamista. No hace falta ser comprador de primera vez.",
    })
  }

  out.push({
    id: "state",
    name: "Asistencia de pago inicial del estado (Florida Housing)",
    fit: govFit("alta"),
    what: "Ayuda para el pago inicial y los gastos de cierre, en forma de segundo préstamo a 0% o diferido, que se paga al vender o refinanciar, o de subsidio que no se devuelve, según el programa.",
    who: "Compradores de primera vez con ingresos y precio de compra dentro de los límites de su condado, usando un prestamista participante.",
    check: "Límite de ingreso del condado para el tamaño de tu hogar, límite de precio, puntaje mínimo del prestamista y un curso de comprador (suele ser en línea).",
  })

  if (hero || a.work === "") {
    out.push({
      id: "heroes",
      name: "Florida Hometown Heroes (trabajadores de Florida)",
      fit: hero ? govFit("alta") : "revisar",
      what: "Programa del estado para personas que trabajan tiempo completo en Florida, con ayuda para la entrada y los gastos de cierre además de beneficios en el préstamo.",
      who: "Trabajadores de tiempo completo para un empleador en Florida (maestros, salud, policía, bomberos y muchas otras ocupaciones), compradores de primera vez, con límites de ingreso.",
      check: "Si hay fondos disponibles en este momento: el programa abre por rondas y se puede agotar. Un prestamista participante lo confirma el mismo día.",
    })
  }

  out.push({
    id: "county",
    name: sofla ? `Programa del condado de ${a.county} para compradores de primera vez` : "Programa de tu condado o ciudad",
    fit: a.county === "Otro lugar de Florida" ? (govOk ? "posible" : "revisar") : govFit("alta"),
    what: "Muchos condados y algunas ciudades del Sur de la Florida ofrecen ayuda para el pago inicial y el cierre, normalmente como segundo préstamo diferido o perdonable. A veces se puede combinar con la ayuda del estado.",
    who: "Compradores de primera vez que vivirán en la casa, con ingreso bajo o moderado para el condado y precio dentro del límite. Algunas ciudades solo aplican dentro de sus límites.",
    check: "Si el programa tiene fondos abiertos, la lista de espera y si la casa está dentro del condado o la ciudad que ofrece la ayuda.",
  })

  out.push({
    id: "fha",
    name: "Préstamo FHA con 3.5% de entrada + regalo de familia",
    fit: lowCredit ? "revisar" : itin ? "revisar" : "alta",
    what: "Préstamo con pago inicial bajo. Todo el pago inicial puede venir como regalo de un familiar, documentado con una carta de regalo.",
    who: "Compradores con número de seguro social y crédito desde 580 (con menos, se puede con 10% de entrada en algunos casos). No hace falta ser de primera vez.",
    check: "La carta de regalo y de dónde sale el dinero del familiar; tu relación deuda/ingreso.",
  })

  out.push({
    id: "seller",
    name: "Que el vendedor pague parte de tus gastos de cierre",
    fit: "alta",
    what: "En la oferta se puede pedir que el vendedor aporte a tus gastos de cierre. Eso baja el efectivo que necesitas el día del cierre.",
    who: "Cualquier comprador; cuánto se puede pedir depende del tipo de préstamo y de lo que acepte el vendedor.",
    check: "El tope del tipo de préstamo y la estrategia de la oferta: aquí Catherine negocia por ti.",
  })

  if (itin) {
    out.push({
      id: "itin",
      name: "Préstamo con ITIN",
      fit: "alta",
      what: "Préstamos de bancos y prestamistas privados para personas que declaran impuestos con ITIN. Suelen pedir más entrada que un FHA y la tasa puede ser más alta.",
      who: "Personas con ITIN, historial de impuestos y de pagos (renta, servicios) que se pueda documentar.",
      check: "Cuánta entrada pide cada prestamista y cuántos años de declaraciones de impuestos. Los programas de gobierno de ayuda casi nunca aplican con ITIN.",
    })
  }

  if (a.proof === "Soy independiente (1099 / negocio propio)") {
    out.push({
      id: "self",
      name: "Préstamo para independientes (estados de cuenta bancarios)",
      fit: "posible",
      what: "Si tus declaraciones de impuestos muestran poco ingreso por las deducciones, hay préstamos que calculan tu ingreso con 12 a 24 meses de estados de cuenta.",
      who: "Trabajadores independientes y dueños de negocio con historial estable.",
      check: "Entrada mínima y tasa, normalmente más altas que un FHA; un FHA con tus declaraciones puede salir mejor si el ingreso declarado alcanza.",
    })
  }

  const order: Record<Fit, number> = { alta: 0, posible: 1, revisar: 2 }
  return out.sort((x, y) => order[x.fit] - order[y.fit])
}

/** Notes shown above the list — what stands out in their answers. */
export function headsUp(a: Answers): string[] {
  const n: string[] = []
  if (a.firstTime === "No") n.push("La mayoría de los programas de ayuda piden no haber sido dueño de una vivienda en los últimos 3 años. Si vendiste hace más de 3 años, cuentas como primera vez.")
  if (a.income === "Más de $160,000") n.push("Con este ingreso es probable que pases los límites de los programas de gobierno; el regalo de familia y los aportes del vendedor sí te sirven.")
  if (a.credit === "Menos de 580") n.push("Con crédito por debajo de 580 casi todos los programas piden subirlo primero. Unos meses de trabajo en el crédito pueden abrirte el FHA y la ayuda del estado.")
  if (a.credit === "No lo sé") n.push("Saber tu puntaje es el primer paso: un prestamista lo revisa en la precalificación.")
  if (a.savings === "Menos de $5,000") n.push("Aun con ayuda para la entrada, guarda para la inspección, la tasación y unos meses de reserva; pregunta cuánto efectivo exige cada programa de tu parte.")
  return n
}
