'use strict'
const {createECDH,createCipheriv,randomBytes,hkdfSync,createHash,ECDH}=require('node:crypto')
const {gzipSync}=require('node:zlib')
const site='https://ai-replay-studio-26.vercel.app/'
const info=Buffer.from('AI Replay web v1')

function receiver(code){
 if(!/^[A-Za-z0-9_-]{44}$/.test(code))throw Error('Invalid pairing code.')
 const pub=Buffer.from(code,'base64url')
 if(pub[0]!==2&&pub[0]!==3)throw Error('Invalid pairing key.')
 ECDH.convertKey(pub,'prime256v1')
 return pub
}

function webLink(stats,pub){
 const exchange=createECDH('prime256v1')
 const sender=exchange.generateKeys()
 const iv=randomBytes(12)
 const key=hkdfSync('sha256',exchange.computeSecret(pub),iv,info,32)
 const cipher=createCipheriv('aes-256-gcm',key,iv)
 const body=gzipSync(JSON.stringify(stats))
 const encrypted=Buffer.concat([sender,iv,cipher.update(body),cipher.final(),cipher.getAuthTag()])
 const id=createHash('sha256').update(pub).digest('hex').slice(0,32)
 // Only the originating tab holds the private key. No API requests or local server.
 return site+'#r1.'+id+'.'+encrypted.toString('base64url')
}
// Browser names are fixed here. Never execute a caller-supplied program or shell.
const macBrowsers=new Map([
 ['chrome','com.google.Chrome'],['safari','com.apple.Safari'],['firefox','org.mozilla.firefox'],
 ['edge','com.microsoft.edgemac'],['brave','com.brave.Browser'],['comet','ai.perplexity.comet']
])
module.exports={receiver,webLink,macBrowsers}
