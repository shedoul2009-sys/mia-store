'use strict'
const themeMedia=window.matchMedia('(prefers-color-scheme: dark)')
const themeModes=['system','light','dark']
function savedTheme(){
 try{
  const mode=localStorage.getItem('market-theme')
  return themeModes.includes(mode)?mode:'system'
 }catch{return 'system'}
}
let themeMode=savedTheme()
function applyTheme(){
 const dark=themeMode==='dark'||(themeMode==='system'&&themeMedia.matches)
 document.documentElement.dataset.theme=dark?'dark':'light'
 document.getElementById('theme-color').setAttribute('content',dark?'#000000':'#ffffff')
 // Non-translucent bar keeps system indicators readable on older iOS.
 // The OS may keep the bar style chosen at launch; the page always updates.
 document.getElementById('status-bar-style').setAttribute('content',dark?'black':'default')
}
function chooseTheme(mode){
 if(!themeModes.includes(mode))return
 themeMode=mode
 try{localStorage.setItem('market-theme',mode)}catch{}
 applyTheme()
}
applyTheme()
if(themeMedia.addEventListener)themeMedia.addEventListener('change',()=>{if(themeMode==='system')applyTheme()})
else if(themeMedia.addListener)themeMedia.addListener(()=>{if(themeMode==='system')applyTheme()})
