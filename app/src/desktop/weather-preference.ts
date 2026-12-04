import {useEffect,useState} from 'react';

export const WEATHER_STATES=['sun','rain','storm','snow'] as const;
export type Weather=typeof WEATHER_STATES[number];
export type WeatherPreference=Weather|'cycle';
const key='hearth22.weather.v1';
const changed='hearth:weather-preference';
function readWeather():WeatherPreference {
 try {const s=localStorage.getItem(key); if(s==='cycle'||WEATHER_STATES.includes(s as Weather))return s as WeatherPreference;}catch{/* private storage */}
 return 'rain';
}
export function useWeatherPreference(){
 const [value,setValue]=useState(readWeather);
 useEffect(()=>{
  const sync=()=>setValue(readWeather());
  const onStorage=(e:StorageEvent)=>{if(e.key===key||e.key===null)sync();};
  window.addEventListener('storage',onStorage);window.addEventListener(changed,sync);sync();
  return()=>{window.removeEventListener('storage',onStorage);window.removeEventListener(changed,sync);};
 },[]);
 const choose=(next:WeatherPreference)=>{
  setValue(next);
  try{localStorage.setItem(key,next);window.dispatchEvent(new Event(changed));}catch{/* current view remains usable */}
 };
 return [value,choose] as const;
}
export function useWeatherTarget():Weather{
 const [pref]=useWeatherPreference();
 const [cycle,setCycle]=useState<Weather>('rain');
 useEffect(()=>{
  if(pref!=='cycle')return;
  const next=()=>setCycle(WEATHER_STATES[Math.floor(Date.now()/120_000)%WEATHER_STATES.length]);
  next();
  const timer=window.setInterval(next,2000);
  return()=>window.clearInterval(timer);
 },[pref]);
 return pref==='cycle'?cycle:pref;
}
