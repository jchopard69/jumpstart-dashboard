import {Watch,type Search} from '@/lib/veille/watch'
export default function Page({searchParams}:{searchParams:Search}){return <Watch query={searchParams}/>}
