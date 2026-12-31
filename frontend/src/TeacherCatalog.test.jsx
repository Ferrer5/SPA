import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ResourceDirectory } from './Directory'
import { CatalogTable } from './TeacherCatalog'
import CurriculumInstructors from './CurriculumInstructors'
import { components } from './curriculumFlow'

const teachers = [
  {id:1,first_name:'Ana',last_name:'Lim',is_active:true,catalog_subject_ids:[10]},
  {id:2,first_name:'Ana',last_name:'Lim',is_active:true,catalog_subject_ids:[10,11]},
  {id:3,first_name:'Leo',last_name:'Cruz',is_active:true,catalog_subject_ids:[]},
  {id:4,first_name:'Former',last_name:'Teacher',is_active:false,catalog_subject_ids:[10]},
]
const subjects = [
  {id:10,code:'CC 112',title:'Programming',is_active:true,total_units:2,hours_per_week:2},
  {id:11,code:'CC 112L',title:'Programming (Lab)',is_active:true,total_units:1,hours_per_week:2.5},
]
function renderStep(items,readonly=false) {
  return renderToStaticMarkup(<CurriculumInstructors teachers={teachers}
    rows={components({curriculum_subjects:items})} readonly={readonly}/>)
}
const item = {id:11,subject:10,subject_code:'CC 112',copied_lec_hours:2,copied_lab_hours:0,meetings:[]}
const lab = {id:12,subject:11,subject_code:'CC 112L',copied_lec_hours:0,copied_lab_hours:2.5,meetings:[]}

describe('Reusable instructor suggestions', () => {
  it('separates the teacher catalog from the term-specific menu and Rooms', () => {
    const render = (kind,rows) => renderToStaticMarkup(
      <ResourceDirectory kind={kind} rows={rows} subjects={subjects} selected={[]}/>)
    const html = render('teachers',teachers)
    expect(html.match(/>Assign subjects</g)).toHaveLength(3)
    expect(html.match(/>Manage section assignments</g)).toHaveLength(3)
    expect(html).toContain('Assigned subjects')
    expect(html).toContain('CC 112L')
    expect(html).toContain('Ana Lim (T-002)')
    expect(render('rooms',[{id:1,name:'Lab',is_active:true}])).not.toContain('Assign subjects')
  })
  it('preserves exact codes and configured contact hours in the picker', () => {
    const html = renderToStaticMarkup(<CatalogTable visible={subjects} selected={new Set([11])}/>)
    expect(html).toContain('aria-label="CC 112"')
    expect(html).toContain('aria-label="CC 112L"')
    expect(html.match(/data-selected="true"/g)).toHaveLength(1)
    expect(html).toContain('2h 30m')
  })
  it('matches the subject ID, excludes inactive and assigned suggestions and permits any active instructor', () => {
    const html = renderStep([{...item,lec_instructor:1},lab])
    expect(html).not.toContain('Assign Ana Lim (T-001) to')
    expect(html).toContain('Assign Ana Lim (T-002) to CC 112 LEC')
    expect(html).toContain('Assign Ana Lim (T-002) to CC 112L LAB')
    expect(html).not.toContain('Former Teacher')
    expect(html).toContain('Leo Cruz')
    expect(html).not.toContain('Assign Leo Cruz')
    expect(html).toContain('1 of 2 assigned')
  })
  it('keeps independent LEC and LAB teams for one combined subject', () => {
    const combined = {...item,copied_lab_hours:3,lec_instructors:[1,2]}
    const html = renderStep([combined])
    expect(html).toContain('rowSpan="2"')
    expect(html).toContain('All added')
    expect(html).toContain('Assign Ana Lim (T-001) to CC 112 LAB')
    expect(html).not.toContain('Assign Ana Lim (T-001) to CC 112 LEC')
    expect(renderStep([combined],true)).not.toContain('Suggested teachers')
  })
})
