## Executing program

* How to run the program

## bun
```
bun run ./001/login.ts
```


### npx
```
npx ts-node src/login.ts
```

Let's say you have a file called hello.ts:

// hello.ts
const name: string = 'John';
console.log(`Hello, ${name}!`);

Instead of doing:
tsc hello.ts && node hello.js

You can just run:
npx ts-node hello.ts