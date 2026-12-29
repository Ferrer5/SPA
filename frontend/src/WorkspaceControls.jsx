import { useId } from 'react'

export function PageHeading({ title, navigate, children, count }) {
  return <>
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      {title === 'School Years' ? 'Director' : <button type="button" onClick={() => navigate('director')}>Director</button>}
      {' / '}{title}
    </nav>
    <div className="page-heading">
      <h1 tabIndex={-1}>{title}{count != null && <span className="catalog-count">{count}</span>}</h1>
      {children && <div className="page-actions">{children}</div>}
    </div>
  </>
}

// Keep the native picker for keyboard access and mobile selection inside scrolling tables.
export function MoreActions({ name, choices, onPick, disabled }) {
  const label = 'Actions for '+name
  return <select className="action-menu more-actions" aria-label={label} title={label} value="" disabled={disabled}
    onChange={e => onPick(e.target.value)}>
    <option disabled value="">⋯</option>
    {choices.map(([value,title]) => <option key={value} value={value}>{title}</option>)}
  </select>
}

export function RecordsTable({ label, rows, columns, cells, actions, check }) {
  return <div className="record-table">
    <table aria-label={label}>
      <thead><tr>{check && <th className="check-cell" scope="col" aria-label="Select"/>}
        {columns.map(col => <th key={col} scope="col">{col}</th>)}
        <th scope="col" className="action-cell">Actions</th>
      </tr></thead>
      <tbody>{rows.map(row => {
        const [name,...values] = cells(row)
        return <tr key={row.id}>
          {check && <td className="check-cell">{check(row)}</td>}
          <th scope="row" data-column={columns[0]}>{name}</th>
          {values.map((value,i) => <td key={columns[i+1]} data-label={columns[i+1]}>{value}</td>)}
          <td className="action-cell"><div className="row-tools">{actions(row)}</div></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

export function Tabs({ labels, current, select, name, compact, children }) {
  const id = useId()
  function move(event, index) {
    const count = labels.length
    const target = {ArrowLeft:(index+count-1)%count, ArrowRight:(index+1)%count, Home:0, End:count-1}[event.key]
    if (target == null) return
    event.preventDefault()
    event.currentTarget.parentElement.children[target].focus()
    select(target)
  }
  return <>
    <div role="tablist" aria-label={name} className={compact ? 'settings-switch' : 'settings-tabs'}>
      {labels.map((label,index) => <button key={label} type="button" id={id+'-tab-'+index} role="tab"
        aria-selected={current === index} tabIndex={current === index ? 0 : -1} aria-controls={id+'-panel-'+index}
        onClick={() => select(index)} onKeyDown={e => move(e,index)}>{label}</button>)}
    </div>
    {labels.map((label,index) => <div role="tabpanel" key={label} hidden={current !== index}
      aria-labelledby={id+'-tab-'+index} id={id+'-panel-'+index}>
      {current === index && children}
    </div>)}
  </>
}
