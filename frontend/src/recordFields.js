const definitions = {
  'school-years': ['school year', [{key:'name',label:'School year',placeholder:'2026-2027',pattern:'[0-9]{4}-[0-9]{4}'}]],
  teachers: ['teacher', [
    {key:'first_name',label:'First name',maxLength:100},
    {key:'middle_initial',label:'Middle initial',required:false,maxLength:10},
    {key:'last_name',label:'Last name',maxLength:100},
  ]],
  rooms: ['room', [{key:'name',label:'Room name',maxLength:100}]],
  settings: ['school information', [
    {key:'campus_name',label:'Campus name',required:false}, {key:'school_address',label:'School address'},
  ]],
  signatories: ['legacy signatory', [
    {key:'role',label:'Role',maxLength:100}, {key:'full_name',label:'Full name',required:false,maxLength:200},
    {key:'position',label:'Position',required:false,maxLength:200},
  ]],
}

export function recordFields(kind, row, classTypes, remove) {
  const [name,fields] = kind === 'class-types' ? ['class type', [
    {key:'name',label:'Class type',locked:true,options:['Day','Night'].filter(n => row?.name === n ||
      !classTypes.some(t => t.name === n)).map(n => ({id:n,label:n}))},
    {key:'starts_at',label:'Start time',type:'time'}, {key:'ends_at',label:'End time',type:'time'},
  ]] : definitions[kind]
  return {title:(remove ? 'Remove ' : row ? 'Edit ' : 'Add ')+name, fields, path:kind+'/', row, remove,
    singleton:kind === 'settings', impact:remove ?
      'Remove '+[row.role,row.full_name,row.position].filter(Boolean).join(' · ')+
      ' from legacy signatories? Saved curriculum signatories and printed schedules will stay unchanged.' : null}
}
