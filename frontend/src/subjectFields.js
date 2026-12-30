// SUBCODE is a workbook identifier. All user-facing labels use the official code.
export const columns = [
  ['code', 'Subject code'], ['title', 'Descriptive title'], ['total_units', 'Total units'],
  ['lab_code', 'Subject LAB'], ['lab_units', 'LAB units'], ['lec_code', 'Subject LEC'],
  ['lec_units', 'LEC units'], ['lec_hours', 'LEC hours'], ['lab_hours', 'LAB hours'],
]

export const catalogColumns = [
  ['code','Subject code'], ['title','Descriptive title'], ['lab_units','LAB'], ['lec_units','LEC'],
  ['weekly_minutes','Hours'],
]

export function subjectType({lab_units,lec_units}) {
  return Number(lec_units) ? (Number(lab_units) ? 'combined' : 'lec') : (Number(lab_units) ? 'lab' : 'none')
}

export function subjectValues(subject, rates) {
  const code = subject.code.trim()
  const lab = Number(subject.lab_units)
  const lec = Number(subject.lec_units)
  const hours = (n, kind) => rates ? Number((n * rates[kind + '_minutes_per_unit'] / 60).toFixed(6)) : '—'
  return {
    ...subject, code, total_units: lab + lec,
    weekly_minutes: rates ? lab * rates.lab_minutes_per_unit + lec * rates.lec_minutes_per_unit : null,
    lab_code: code ? code + 'LAB' : '—', lec_code: code ? code + 'LEC' : '—',
    lab_hours: hours(lab, 'lab'), lec_hours: hours(lec, 'lec'),
  }
}

export function subjectRows(subjects, rates, search, status, type, sort) {
  const query = search.trim().toLowerCase()
  const collator = new Intl.Collator('en', {numeric:true, sensitivity:'base'})
  return subjects.filter(row => {
    if (status !== 'all' && row.is_active !== (status === 'active')) return false
    const kind = subjectType(row)
    if (type !== 'all' && kind !== type) return false
    return [row.code, row.title, row.code + 'LAB', row.code + 'LEC'].some(s => s.toLowerCase().includes(query))
  }).map(subject => subjectValues(subject, rates)).sort((a,b) => {
    const left = a[sort.key]
    const right = b[sort.key]
    const difference = typeof left === 'number' ? left - right : collator.compare(left,right)
    return difference * sort.direction || collator.compare(a.code,b.code)
  })
}
