"""Minimal KiCad s-expression reader."""


class S(str):
    """quoted string atom"""


LP, RP = object(), object()


def tokenize(t):
    out, i, n = [], 0, len(t)
    while i < n:
        c = t[i]
        if c in ' \t\r\n': i += 1
        elif c == '(': out.append(LP); i += 1
        elif c == ')': out.append(RP); i += 1
        elif c == '"':
            j, buf = i + 1, []
            while t[j] != '"':
                if t[j] == '\\':
                    nx = t[j + 1]
                    buf.append({'n': '\n', '\\': '\\', '"': '"'}.get(nx, '\\' + nx)); j += 2
                else:
                    buf.append(t[j]); j += 1
            out.append(S(''.join(buf))); i = j + 1
        else:
            j = i
            while t[j] not in ' \t\r\n()': j += 1
            out.append(t[i:j]); i = j
    return out


def parse(text):
    stack = [[]]
    for tok in tokenize(text):
        if tok is LP: stack.append([])
        elif tok is RP: l = stack.pop(); stack[-1].append(l)
        else: stack[-1].append(tok)
    return stack[0][0]


def find(l, key):
    for e in l:
        if isinstance(e, list) and e and e[0] == key: return e


def findall(l, key):
    return [e for e in l if isinstance(e, list) and e and e[0] == key]


def prop(fp, name):
    for p in findall(fp, 'property'):
        if p[1] == name: return p
