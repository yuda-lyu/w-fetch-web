import rollupFiles from 'w-package-tools/src/rollupFiles.mjs'
import getFiles from 'w-package-tools/src/getFiles.mjs'


let fdSrc = './src'
let fdTar = './dist'


rollupFiles({
    fns: 'WFetchWeb.mjs',
    fdSrc,
    fdTar,
    nameDistType: 'kebabCase',
    globals: {
        'child_process': 'child_process',
        'util': 'util',
        'path': 'path',
        'url': 'url',
        'module': 'module',
        'net': 'net',
        'dns': 'dns',
        '@mozilla/readability': '@mozilla/readability',
        'jsdom': 'jsdom',
        'w-playwright': 'w-playwright',
    },
    external: [
        'child_process',
        'util',
        'path',
        'url',
        'module',
        'net',
        'dns',
        '@mozilla/readability',
        'jsdom',
        'w-playwright',
    ],
})
