Yes, you can use `nodemon` in conjunction with `ts-node` to run your TypeScript application and automatically restart it upon file changes. This setup streamlines the development process by eliminating the need for manual restarts.

### ✅ Prerequisites

Ensure that both `nodemon` and `ts-node` are installed as development dependencies in your project:

```bash
npm install --save-dev nodemon ts-node
```



### 🚀 Running with `nodemon` and `ts-node`

To execute your TypeScript file (e.g., `hello.ts`) and have it restart automatically on changes, you can use the following command:

```bash
npx nodemon --watch 'src/**/*.ts' --exec 'npx ts-node' src/hello.ts
```



This command tells `nodemon` to watch all `.ts` files in the `src` directory and execute them using `ts-node`.

### 📦 Adding a Script to `package.json`

For convenience, you can add a script to your `package.json` to simplify the command:

```json
"scripts": {
  "dev": "nodemon --watch 'src/**/*.ts' --exec 'npx ts-node' src/hello.ts"
}
```



Now, you can start your development server with:

```bash
npm run dev
```



### ⚙️ Alternative: Using a `nodemon.json` Configuration File

Alternatively, you can create a `nodemon.json` file in your project's root directory to configure `nodemon`:

```json
{
  "watch": ["src"],
  "ext": "ts",
  "exec": "npx ts-node src/hello.ts"
}
```



With this configuration, simply running `npx nodemon` will watch your TypeScript files and restart the application upon changes.

### 📝 Notes

* Ensure that your TypeScript configuration (`tsconfig.json`) is properly set up to work with `ts-node`.
* If you're using ECMAScript modules (`"type": "module"` in `package.json`), additional configuration may be necessary.

By integrating `nodemon` with `ts-node`, you can enhance your development workflow, allowing for efficient and automatic restarts of your TypeScript application upon file changes.
