import {BrowserRouter,Routes,Route,Navigate} from "react-router-dom";import App from "./App";
export default function Router(){return <BrowserRouter><Routes><Route path="/*" element={<App/>}/></Routes></BrowserRouter>}
