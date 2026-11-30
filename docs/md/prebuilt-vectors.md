# Prebuilt vectors
A prebuilt vector index is computed once at build time and committed as a file. At search time only the question is turned into a vector and compared with the stored ones by cosine similarity. No database or embedding server is needed to read the index.
