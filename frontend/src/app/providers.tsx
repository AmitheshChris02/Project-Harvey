import React,{createContext,useContext,useMemo,useState} from "react";import type {User} from "../types";import {identities} from "../services/mock/seed";import {getIdentity,setIdentity,clearIdentity} from "../services/auth-client";
type Auth={user:User|null;login:(id:string)=>void;logout:()=>void;switchIdentity:(id:string)=>void;token:string|null};
const C=createContext<Auth>({user:null,login:()=>{},logout:()=>{},switchIdentity:()=>{},token:null});
export const AuthProvider=({children}:{children:React.ReactNode})=>{const [id,setId]=useState<string|null>(getIdentity());const user=identities.find(x=>x.user.id===id)?.user??null;const value=useMemo(()=>({user,token:null,login:(next:string)=>{setIdentity(next);setId(next)},switchIdentity:(next:string)=>{setIdentity(next);setId(next)},logout:()=>{clearIdentity();setId(null)}}),[user]);return <C.Provider value={value}>{children}</C.Provider>};
export const useAuth=()=>useContext(C);
