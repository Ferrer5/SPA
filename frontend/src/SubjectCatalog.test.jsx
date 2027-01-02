import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import SubjectCatalog, { SubjectForm } from './SubjectCatalog'
import SubjectImport from './SubjectImport'
import ImportPreview from './ImportPreview'
import { columns, catalogColumns, subjectRows, subjectValues } from './subjectFields'

const rates = { lec_minutes_per_unit: 60, lab_minutes_per_unit: 180 }
const sample = { id: 1, code: 'CC 112L', title: 'Programming (Lab)', subcode: 'Private-42',
  lab_units: 3, lec_units: 0, is_active: true }

describe('Director Subjects', () => {
  it('keeps internal spaces and appends both component suffixes to the full subject code', () => {
    expect(subjectValues(sample, rates)).toMatchObject({
      lab_code: 'CC 112LLAB', lec_code: 'CC 112LLEC', total_units: 3, lab_hours: 9, lec_hours: 0,
    })
    expect(subjectValues({ ...sample, code: ' CC 214 L ' }, rates).lab_code).toBe('CC 214 LLAB')
  })

  it('uses the configured minutes per unit and waits for the settings before showing hours', () => {
    expect(subjectValues(sample, null).lab_hours).toBe('—')
    expect(subjectValues({ ...sample, lab_units: 1, lec_units: 2 },
      { lec_minutes_per_unit: 45, lab_minutes_per_unit: 125 })).toMatchObject({
      total_units: 3, lec_hours: 1.5, lab_hours: 2.083333,
    })
  })

  it('renders each Director record once, including matching codes and a two-component subject', () => {
    const subjects = [
      {id:1,code:'CC111',title:'Computing (Lecture)',lec_units:2,lab_units:0,is_active:true},
      {id:2,code:'CC111L',title:'Computing (Lab)',lec_units:0,lab_units:1,is_active:true},
      {id:3,code:'CC112',title:'Programming',lec_units:2,lab_units:1,is_active:true},
    ]
    const html = renderToStaticMarkup(<SubjectCatalog subjects={subjects} selected={[2]}
      check={s => <input type="checkbox" value={s.id}/>}/>)
    const rows = html.split('<tbody>')[1].split('</tbody>')[0].match(/<tr.*?<\/tr>/g)
    expect(rows).toHaveLength(3)
    for (const subject of subjects) {
      const row = rows.find(r => r.includes('>'+subject.code+'</button>'))
      expect(row).toContain(subject.title)
      expect(row).toContain('value="'+subject.id+'"')
      expect(row.includes('class="marked"')).toBe(subject.id === 2)
    }
    const filtered = (query, kind) => subjectRows(subjects,rates,query,'active',kind,{key:'code',direction:1})
    expect(filtered('Computing','all').map(s => s.weekly_minutes)).toEqual([120,180])
    expect(filtered('cc111l','all').map(s => s.id)).toEqual([2])
    expect(filtered('cc111l','lab').map(s => s.id)).toEqual([2])
    expect(filtered('','combined')).toMatchObject([{id:3,total_units:3,weekly_minutes:300}])
  })

  it('filters by component and status and orders by calculated values', () => {
    const mixed = { ...sample, id: 2, code: 'CompTech 111', lab_units: 4, lec_units: 3, is_active: false }
    const lecture = { ...sample, id: 3, code: 'CC 112', lab_units: 0, lec_units: 2 }
    const rows = (query, status, kind) => subjectRows([sample, mixed, lecture], rates, query, status, kind,
      {key:'lab_hours', direction:-1}).map(s => s.code)
    expect(rows('', 'all', 'all')).toEqual(['CompTech 111', 'CC 112L', 'CC 112'])
    expect(rows('112llab', 'active', 'lab')).toEqual([])
    expect(rows('', 'inactive', 'combined')).toEqual(['CompTech 111'])
    expect(rows('CC', 'active', 'lec')).toEqual(['CC 112'])
  })

  it('opens on the list with add and import actions above it, keeps Excel order, and shows only one official code', () => {
    const html = renderToStaticMarkup(<SubjectCatalog subjects={[sample]} selected={[]} check={()=>null} />)
    expect(html).not.toContain('Save subject')
    expect(html).not.toContain('<dialog')
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(2)
    for (const label of ['Add subject', 'Import subjects']) {
      expect(html.indexOf(label)).toBeGreaterThan(0)
      expect(html.indexOf(label)).toBeLessThan(html.indexOf('Subjects on file'))
    }
    expect(html).toContain('Export all to Excel')
    expect(html).not.toMatch(/SUBCODE|Private-42/i)
    expect(html).toContain('Usage &amp; instructors')
    expect(columns.map(([,label])=>label)).toEqual(['Subject code','Descriptive title','Total units',
      'Subject LAB','LAB units','Subject LEC','LEC units','LEC hours','LAB hours'])
    const header = html.split('<thead>')[1].split('</thead>')[0]
    expect(header).not.toContain('Units')
    expect(catalogColumns.map(([,label])=>label)).toEqual(['Subject code','Descriptive title','LAB','LEC','Hours'])
    expect(html).toContain('<td data-label="LAB">3</td><td data-label="LEC">0</td>')
    const positions = catalogColumns.map(([,label]) => header.indexOf(label))
    expect(positions.every((pos,i) => pos >= 0 && (!i || pos > positions[i-1]))).toBe(true)
  })

  it('sorts on each component independently even when subjects have the same total', () => {
    const mixed = { ...sample, code: 'AP 1', lab_units: 1, lec_units: 2 }
    const lecture = { ...sample, code: 'AST 111', lab_units: 0, lec_units: 3 }
    const sorted = key => subjectRows([sample, mixed, lecture], rates, '', 'all', 'all',
      { key, direction: 1 }).map(row => row.code)
    expect(sorted('lab_units')).toEqual(['AST 111', 'AP 1', 'CC 112L'])
    expect(sorted('lec_units')).toEqual(['CC 112L', 'AP 1', 'AST 111'])
  })

  it('uses component labels in the catalog and keeps the curriculum form unchanged', () => {
    const catalog = renderToStaticMarkup(<SubjectForm splitUnits edit={sample} rates={rates}/>)
    expect(catalog).toContain('<label>LAB units<input')
    expect(catalog).not.toContain('Total units')
    expect(catalog).toContain('<dt>Hours</dt><dd>9h</dd>')
    const curriculum = renderToStaticMarkup(<SubjectForm edit={sample} rates={rates}/>)
    expect(curriculum).toContain('<label>Units<input')
    expect(curriculum).toContain('<dt>Total units</dt><dd>3</dd>')
    expect(curriculum).toContain('<dt>Weekly hours</dt><dd>9h</dd>')
  })

  it('gates import confirmation and keeps private identifiers out of the review table', () => {
    const start = renderToStaticMarkup(<SubjectImport />)
    expect(start).toContain('accept=".csv,.xlsx"')
    expect(start).toContain('Download standard XLSX template')
    expect(start).toContain('Step 1 of 2')
    expect(start).toContain('disabled="">Preview subjects')
    expect(start).not.toContain('Back to file')
    const html = renderToStaticMarkup(<ImportPreview preview={{
      rows: [{ ...sample, row: 2, valid: false }], can_confirm: false, errors: ['Row 2 is invalid'],
    }}/>)
    expect(html).toContain('Download error list')
    expect(html).toContain('disabled="">Import subjects')
    expect(html).not.toContain('Private-42')
  })

  it('shows the exact commit size and disables cancel and back while the import is saving', () => {
    const preview = { rows: [2,3].map(row => ({ ...sample, row, valid:true })), can_confirm:true }
    const ready = renderToStaticMarkup(<ImportPreview preview={preview} fileName="list.csv"/>)
    expect(ready).toContain('Import 2 subjects')
    expect(ready).toContain('list.csv')
    const busy = renderToStaticMarkup(<ImportPreview preview={preview} busy/>)
    expect(busy).toContain('disabled="">Back to file')
    expect(busy).toContain('disabled="">Cancel')
    expect(busy).toContain('disabled="">Importing…')
  })

  it('places errors next to the affected subject, offers a filter and keeps global errors visible', () => {
    const preview = {
      rows: [{ ...sample, row:2, valid:false }, { ...sample, row:3, code:'NEXT', valid:true }],
      errors: ['Row 2: LAB units missing.', 'Check your file.'], can_confirm:false,
    }
    const html = renderToStaticMarkup(<ImportPreview preview={preview}/>)
    expect(html).toContain('Errors only (1)')
    expect(html).toContain('Check your file.')
    expect(html.indexOf('Row 2: LAB units missing.')).toBeGreaterThan(html.indexOf('CC 112L'))
    expect(html.indexOf('Row 2: LAB units missing.')).toBeLessThan(html.indexOf('NEXT'))
  })
})
