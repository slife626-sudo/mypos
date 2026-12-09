/** তালিকায় কিবোর্ডে (↑↓) বাছাই করা সারি সবসময় দেখা যাবে — ref={i === hi ? scrollHi : undefined} */
export const scrollHi = (el: HTMLElement | null) => {
  el?.scrollIntoView({ block: "nearest" });
};
