#!/bin/zsh
setopt pipefail
M=${0:A:h}/mcp.mjs
I=(npx -y @modelcontextprotocol/inspector --cli node $M)
echo "== 1. tools/list =="; $I --method tools/list | python3 -c "import json,sys;[print(' -',t['name'],':',t['description']) for t in json.load(sys.stdin)['tools']]" || exit 1
echo "== 2. list_docs =="; $I --method tools/call --tool-name list_docs | python3 -c "import json,sys;print(json.load(sys.stdin)['content'][0]['text'])" || exit 1
echo "== 3. search_docs 'prebuilt vectors' =="; $I --method tools/call --tool-name search_docs --tool-arg query="prebuilt vectors" --tool-arg k=3 | python3 -c "import json,sys;print(json.load(sys.stdin)['content'][0]['text'])" || exit 1
echo "== 4. get_doc limits =="; $I --method tools/call --tool-name get_doc --tool-arg id=limits | python3 -c "import json,sys;print(json.load(sys.stdin)['content'][0]['text'])" || exit 1
echo "== 5. raw protocol test (node test.mjs) =="; cd ${M:h} && node test.mjs | tail -2
