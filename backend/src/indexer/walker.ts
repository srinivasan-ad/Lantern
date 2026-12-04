// Walks a repo and returns the source files worth indexing.
import { readdir,stat } from "node:fs/promises";
import path from "node:path";

const EXCLUDE_DIR = new Set(['node_modules','.git' , 'build' , 'dist' , '.next' , 'coverage']);
const INCLUDE_EXT = new Set(['.ts' , '.tsx' , '.js' , '.jsx' , '.cjs' , '.mjs']);

export type SourceFile = {
  path: string;
  size: number;
};

/**
 * Finds indexable files under rootDir with an iterative DFS.
 * Skips node_modules, .git, dist, build, .next, coverage and files over 200 KB (usually generated).
 * Only .ts .tsx .js .jsx .mjs .cjs. Sorted by path.
 */
export async function walkRepo(rootDir: string): Promise<SourceFile[]> {
    const rootInfo = await stat(rootDir);
  if (!rootInfo.isDirectory()) {
    throw new Error(`walkRepo expects a folder, got: ${rootDir}`);
  }
  const results : SourceFile[] = [] ;
  const stack : string[] = [rootDir];
  while(stack.length > 0)
  {
    let current : string = stack.pop()!;
    const entries = await readdir(current , {withFileTypes : true});
    for(const entry of entries)
    {
      const fullpath = path.join(current , entry.name);
       if(entry.isFile() && INCLUDE_EXT.has(path.extname(entry.name)))
       {
         const info = await stat(fullpath);
         if(info.size <= 200 * 1024)
         {
          const relativepath = path.relative(rootDir, fullpath).split(path.sep).join("/") ;
          results.push({path : relativepath , size : info.size});
         }
       }
       else if(entry.isDirectory() && !EXCLUDE_DIR.has(entry.name))
       {
         stack.push(fullpath);
       }
    }

  }
  console.log(results.length); 
  return results.sort((a, b) => a.path.localeCompare(b.path));
}
