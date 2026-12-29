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
}

export function recordFields(kind, row, classTypes) {
  const [name,fields] = kind === 'class-types' ? ['class type', [
    {key:'name',label:'Class type',locked:true,options:['Day','Night'].filter(n => row?.name === n ||
      !classTypes.some(t => t.name === n)).map(n => ({id:n,label:n}))},
    {key:'starts_at',label:'Start time',type:'time'}, {key:'ends_at',label:'End time',type:'time'},
  ]] : definitions[kind]
  return {title:(row ? 'Edit ' : 'Add ')+name, fields, path:kind+'/', row, singleton:kind === 'settings'}
}
