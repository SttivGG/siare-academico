import { useId } from 'react';

export function AdventureArt({ map = false }) {
  const id = useId();
  return <svg className="adventure-art" viewBox="0 0 850 330" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id={`${id}sky`} x2="0" y2="1"><stop stopColor={map ? '#85dff3' : '#634bda'}/><stop offset="1" stopColor={map ? '#dcf7fd' : '#9c80f8'}/></linearGradient>
      <linearGradient id={`${id}hill`} x2="0" y2="1"><stop stopColor={map ? '#77e6a3' : '#a99bff'}/><stop offset="1" stopColor={map ? '#22ac86' : '#6b58da'}/></linearGradient>
    </defs>
    <rect width="850" height="330" fill={`url(#${id}sky)`}/>
    <circle cx="672" cy="108" r="105" fill={map ? '#fff6b4' : '#c2aaff'} opacity=".3"/><circle cx="672" cy="108" r="81" fill="none" stroke="#fff" opacity=".22"/>
    <g fill="#fff" opacity={map ? '.8' : '.27'}><path d="M86 83a18 18 0 0 1 23-17 21 21 0 0 1 38 8 13 13 0 0 1 16 13H86z"/><path d="M543 44a13 13 0 0 1 18-12 18 18 0 0 1 29 9 11 11 0 0 1 15 10h-62z"/><path d="M723 49a19 19 0 0 1 24-13 24 24 0 0 1 43 11 13 13 0 0 1 16 14h-83z"/></g>
    <path d="M0 260 113 152 209 222 319 133 438 258 550 151 665 254 736 143 850 244v86H0Z" fill={map ? '#84c5b0' : '#8069ec'}/>
    <path d="m520 184 30-33 38 34-27-8-10 7-8-4zM712 175l24-32 35 31-21-6-12 8-11-6z" fill="#e2f0ff" opacity=".58"/>
    <path d="M0 276q104-50 239-17t238-9q143-59 244-12 78 19 129 9v83H0Z" fill={`url(#${id}hill)`}/>
    {map ? <><path d="M0 316q106-51 234-13t246 10q115-81 229-60 75 14 141-1" fill="none" stroke="#ffefb4" strokeWidth="24"/><path d="M0 316q106-51 234-13t246 10q115-81 229-60 75 14 141-1" fill="none" stroke="#eab86a" strokeWidth="2" strokeDasharray="4 9"/></> : <path d="M470 330q30-72 190-77 79-4 190-29v106Z" fill="#5948bf" opacity=".8"/>}
    <g fill={map ? '#279983' : '#5145b9'}><path d="m775 255 18-42 18 42h-11v14h-13v-14ZM801 249l20-48 20 48h-13v16h-13v-16ZM39 282l18-44 18 44H64v13H51v-13ZM327 278l18-37 18 37h-11v11h-14v-11Z"/></g>
    <g fill={map ? '#fff7b9' : '#ffe492'}><path d="m552 99 3 8 8 3-8 3-3 8-3-8-8-3 8-3zm212 42 3 7 7 3-7 2-3 7-2-7-7-2 7-3z"/><circle cx="583" cy="69" r="3"/><circle cx="749" cy="91" r="3"/><circle cx="694" cy="25" r="2"/></g>
  </svg>;
}
