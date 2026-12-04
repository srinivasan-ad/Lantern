// Splits one file's AST into chunks: functions, classes, methods and leftover top-level code.
import { Node } from "web-tree-sitter";

export type Chunk = {
  id: string;
  filePath: string;
  name: string;
  kind: "module" | "function" | "class" | "method";
  startLine: number;
  endLine: number;
  text: string;
};

function topLevelOf(node: Node): Node {
  let current = node;
  while (current.parent && current.parent.type !== "program") {
    current = current.parent;
  }
  return current;
}

export function chunkFile(filePath: string, root: Node): Chunk[] {
  const chunks: Chunk[] = [];
  const st: Node[] = [root];
  const existing = new Set<number>();
  while (st.length > 0) {
    const node = st.pop()!;
    const old_len = chunks.length;
    if (node.type === "function_declaration" ) {
      const nameNode = node.childForFieldName("name");
      const name = nameNode ? nameNode.text : "anonymous";
      const startLine = node.startPosition.row + 1;

      chunks.push({
        id: `${filePath}#${name}@${startLine}`,
        filePath,
        name,
        kind: "function",
        startLine,
        endLine: node.endPosition.row + 1,
        text: node.text,
      });
    } else if (node.type === "class_declaration" || node.type === "class") {
      const nameNode = node.childForFieldName("name");
      const name = nameNode ? nameNode.text : "anonymous";
      const startLine = node.startPosition.row + 1;

      chunks.push({
        id: `${filePath}#${name}@${startLine}`,
        filePath,
        name,
        kind: "class",
        startLine,
        endLine: node.endPosition.row + 1,
        text: node.text,
      });
    } else if (node.type === "method_definition") {
      const nameNode = node.childForFieldName("name");
      const methodName = nameNode ? nameNode.text : "anonymous";

      const classNode = node.parent?.parent; 
      const className = classNode?.type === "class_declaration" || classNode?.type === "class" ? classNode.childForFieldName("name")?.text ?? "anonynous" : undefined;

      const name = className ? `${className}.${methodName}` : methodName;
      const startLine = node.startPosition.row + 1;

      chunks.push({
        id: `${filePath}#${name}@${startLine}`,
        filePath,
        name,
        kind: "method",
        startLine,
        endLine: node.endPosition.row + 1,
        text: node.text,
      });
    }

    else if(node.type === "variable_declarator")
    {
       const value  = node.childForFieldName("value");
        if (value?.type === "function_expression" || value?.type === "arrow_function") {
      const nameNode = node.childForFieldName("name");
      const name = nameNode ? nameNode.text : "anonymous";
      const startLine = node.startPosition.row + 1;

      chunks.push({
        id: `${filePath}#${name}@${startLine}`,
        filePath,
        name,
        kind: "function",
        startLine,
        endLine: node.endPosition.row + 1,
        text: node.text,
      });
    }

    }

    else if(node.type == "assignment_expression")
    {
      const right = node.childForFieldName("right");
      if(right?.type === "function_expression" || right?.type === "arrow_function")
      {
         const nameNode = node.childForFieldName("left");
        const name = nameNode ? nameNode.text : "anonymous";
        const startLine = node.startPosition.row + 1;
        chunks.push({
        id: `${filePath}#${name}@${startLine}`,
        filePath,
        name,
        kind: "function",
        startLine,
        endLine: node.endPosition.row + 1,
        text: node.text,
      });

      }
    }
    if(chunks.length > old_len) existing.add(topLevelOf(node).id);
    const children = node.namedChildren;
    for (let i = children.length - 1; i >= 0; i--) {
      st.push(children[i]);
    }
  }

const children  = new Set<Node>(root.namedChildren);
let content :  string = "";
let count = 0;
let startLine = 0;
let endLine = 0;
let nextLine = 0;
for(const child of children)
{
    if(!existing.has(child.id)) 
      {
        count += 1;
        if(count == 1) { startLine = child.startPosition.row+1; nextLine = startLine; }
        while (nextLine < child.startPosition.row + 1) { content += "\n"; nextLine++; }
        if (count > 1 && child.startPosition.row + 1 < nextLine) {
          content = content.slice(0, -1) + " " + child.text + "\n";
        } else {
         content += `${child.text}\n`
        }
         nextLine = child.endPosition.row + 2;
         endLine = child.endPosition.row + 1 ;
      }
}
if(count > 0)
{
  const name = "top-level"
       chunks.push({
        id: `${filePath}#${name}@${startLine}`,
        filePath,
        name,
        kind: "module",
        startLine,
        endLine,
        text: content,
      });
}

  return chunks;
}
