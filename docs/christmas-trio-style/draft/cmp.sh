# usage: cmp.sh prefix query time  → 세 장면 캡처
cd "$(dirname "$0")"; J=$(python3 -c "
import json,sys
c=json.load(open('cams.json')); print(json.dumps([{'t':float(sys.argv[2]) ,'cam':c[k],'out':f'out/{sys.argv[1]}_{k}.png'} for k in (sys.argv[3].split(',') if len(sys.argv)>3 else c)]))" "$1" "$3" ${4:-front,face,hands,full}); timeout ${TMO:-110} node shot.cjs "$J" "$2&w=${W:-1280}&h=${H:-720}"
