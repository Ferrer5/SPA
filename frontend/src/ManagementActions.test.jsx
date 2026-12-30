import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { freeSlots, loadTotals, optionsFor } from './actionClient'
import { ActionMenu, BulkBar } from './ManagementActions'
import SectionActions from './SectionActions'

const keys = (...args) => optionsFor(...args).map(([key]) => key)

describe('Director actions', () => {
  it('shows lock, restore and delete only where applicable', () => {
    expect(keys('years', {})).toContain('delete')
    expect(keys('years', {is_current:true})).not.toContain('delete')
    expect(keys('years', {locked:true})).toContain('unlock')
    expect(keys('years', {archived:true})).toEqual(['terms','summary','copy','restore'])
  })
  it('keeps locked or published sections out of destructive workflows', () => {
    expect(keys('curricula', {status:'Draft'})).toContain('reset')
    expect(keys('curricula', {status:'Published'})).not.toContain('reset')
    expect(keys('curricula', {status:'Published'}, {locked:true})).toEqual(['validate','print','copy'])
  })
  it('reactivates inactive records', () => {
    const markup = renderToStaticMarkup(<ActionMenu kind="rooms" row={{id:2,name:'Lab',is_active:false}}/>)
    expect(markup).toContain('Actions for Lab')
    expect(markup).toContain('Reactivate')
    expect(markup).not.toContain('Deactivate')
  })
  it('counts only visible selection IDs still in the source list', () => {
    const markup = renderToStaticMarkup(<BulkBar rows={[{id:1}]} kind="curricula" locked selected={[1,2]}/>)
    expect(markup).toContain('1 selected')
    expect(markup).not.toContain('Publish')
  })
  it('subtracts overlapping blocks and breaks and respects class bounds', () => {
    const slots = freeSlots('Monday', {start:420,end:1020},
      [{day:'Monday',start:360,end:480},{day:'Tuesday',start:480,end:1020}],
      [{day:'Monday',start:600,end:750},{day:'Monday',start:960,end:1080}], [{start:720,end:780}])
    expect(slots).toEqual([[480,600],[780,960]])
  })
  it('counts overlapping teaching time once per day', () => {
    const data = {
      assignments:[{units:1,minutes:60},{units:1,minutes:60}],
      meetings:[{day:'Monday',start:420,end:480},{day:'Monday',start:450,end:510},
        {day:'Monday',start:450,end:480},{day:'Tuesday',start:420,end:480}],
    }
    expect(loadTotals(data)).toEqual({units:2,assigned:120,scheduled:150})
  })
  it('explains incomplete assignments with required minutes', () => {
    const rows = [{name:'A',id:1,curriculum_subjects:[{id:1,subject_code:'S1',copied_lab_hours:3,
      lab_remaining:3,meetings:[],schedule_state:'empty'}]}]
    const markup = renderToStaticMarkup(<SectionActions rows={rows} action="validate"/>)
    expect(markup).toContain('Unscheduled')
    expect(markup).toContain('Missing instructor')
    expect(markup).toContain('180 minutes left')
  })
})
