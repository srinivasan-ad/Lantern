import { error } from "console";

//This function is to get the consine similarity indicating if two vectors are of similar/same direction or not , helps in e,bedding meaningfully.
export function cosineSimilarity(a : number[] , b : number[]) : number
{
    if(a.length != b.length)
    {
          throw new Error(`Vector lengths differ: ${a.length} vs ${b.length}`);
    }
    let dot : number = 0;
    let aSquare : number = 0;
    let bSquare : number = 0;
    for(let i  = 0 ; i < a.length ; i++)
    {
          dot += a[i] * b[i];
          aSquare += a[i] * a[i];
          bSquare += b[i] * b[i];

    }
    
    const magA : number = Math.sqrt(aSquare);
    const magB : number = Math.sqrt(bSquare);
    if(magA === 0 || magB === 0) return 0; 
     const cosine : number = dot/(magA*magB);
     return cosine; 
}
